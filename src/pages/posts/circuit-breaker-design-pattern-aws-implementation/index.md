---
layout: base.njk
title: "Implementing a circuit breaker on AWS"
description: "A hands-on guide to using AWS CDK and DynamoDB to keep a failing third-party service from taking down your application."
image: /assets/articles/circuit-breaker-pattern/arch.jpg
date: '2026-07-26T18:26:25+02:00'
pageClass: article
series: "Design Patterns"
order: 1
seriesTotal: 5
---

Here we are again, I'm writing on my beloved blog after ages. I started this blog with many visions but had a hard time actually following through. Let's mark this as a new beginning. In this article I'll mainly focus on the Circuit Breaker pattern and its implementation.

## What is the Circuit Breaker Pattern?

The name comes from electrical engineering. In your home's fuse box there are circuit breakers (switches that automatically cut power when a fault is detected). If there's a short circuit or an overload, the breaker trips and stops the current before the wiring catches fire. You don't keep pushing electricity through a broken wire hoping it'll fix itself. Once things are safe, you flip the switch back on.

Software has the exact same idea. When a service you depend on starts failing, instead of endlessly retrying, you "trip" the breaker, stop sending requests for a while, let the service breathe and try again once a cooldown period has passed.

The pattern has three states:

- **Closed**: everything is working normally, requests flow through. This is the default state.
- **Open**: too many failures in a row, the breaker has tripped. Requests are rejected immediately, without even touching the failing service.
- **Half-Open**: the cooldown has passed and we cautiously let one request through to probe whether the service has recovered. If it succeeds, we go back to **Closed**. If it fails, we reset the timer and stay **Open**.

If we put this in an architecture diagram, it looks like this:
![architecture](/assets/articles/circuit-breaker-pattern/arch.jpg)

## Where does the state live?

Before wiring any services together, there's one thing that decides the whole shape of the architecture: **where does the breaker's state actually live?**

The Closed / Open / Half-Open state doesn't belong to a single request, it's shared. Every request has to see the *same* breaker: is it open right now, when did the cooldown start. And it has to survive from one request to the next. That rules out a Lambda's memory, which is gone the moment the function finishes, and it rules out a single workflow execution, which only knows about itself. What's left is a small persistent store that every request reads and writes.

For that I'll use **DynamoDB**. Everything else in this setup is plumbing around it.

So the pieces are:

- **API Gateway** receives the incoming requests.
- A **Lambda** reads the breaker state from DynamoDB and decides what to do: call the third party service or reject the request.
- **DynamoDB** holds the shared breaker state.

## Development

I'll use AWS as the infrastructure layer and Node.js for the code. At a high level, what I need is an API that receives requests, a Lambda that checks the circuit state before calling the third party (mocked) service, and a DynamoDB table to persist the circuit state.

## Scenario

Before jumping into the implementation, let's define a scenario. The goal of this article is to solve a real world problem rather than stay hypothetical, so let's say we're building a user registration system that depends on a third party emailing service whose outcome we can't really control. The flow looks like this:

- User registers to our system.
- We save the user's data.
- The email service is triggered to send the user a confirmation email.

We can implement this scenario with two Lambda functions:

- `registerService`
- `emailService`

That's enough to test the flow end to end and validate the circuit breaker implementation.

### Project Creation

#### Initialization of the CDK App
We can start by creating an empty folder, and once we're inside it:

```bash
npx cdk init app --language=typescript
```

This will scaffold a CDK application with a `bin/` entry point and a `lib/` folder where the stacks live.

#### Lambdas

After this, what I usually do is create a few helper classes that scaffold the basic needs. For example, instead of instantiating each Lambda function one by one, I create a reusable builder class so I can manage them from a single, centralized place. The builder class usually looks like this:
```typescript
import { Duration } from "aws-cdk-lib";
import { Architecture, Runtime } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction, NodejsFunctionProps } from "aws-cdk-lib/aws-lambda-nodejs";
import { Construct } from "constructs";

const DEFAULT_PROPS: Partial<NodejsFunctionProps> = {
    runtime: Runtime.NODEJS_24_X,
    architecture: Architecture.ARM_64,
    handler: "handler",
    memorySize: 128,
    timeout: Duration.seconds(10),
};

export class LambdaBuilder {
    constructor(private readonly scope: Construct) {}

    public build(id: string, props?: NodejsFunctionProps): NodejsFunction {
        return new NodejsFunction(this.scope, id, {
            ...DEFAULT_PROPS,
            ...props,
        });
    }
}

```

The only purpose of this class is to create Lambda functions with default properties. So if I need to upgrade the runtime version in the future, I can just change it in `DEFAULT_PROPS`, and as long as no Lambda overrides it with a custom setup, I'm done. On the next deployment, every Lambda picks up the new runtime version.

After creating this helper, we can initialize our Lambdas in CDK like this:
```typescript
const lambdaBuilder = new LambdaBuilder(this);
const emailService = lambdaBuilder.build("EmailService", {
    entry: "src/handlers/email-service.handler.ts",
    environment: {
        shouldFail: "false",
        CIRCUIT_STATUS_TABLE_NAME: dynamodbTable.tableName,
    }
});

const registerService = lambdaBuilder.build("RegisterService", {
    entry: "src/handlers/register.handler.ts",
    environment: {
        EMAIL_SERVICE_FUNCTION_NAME: emailService.functionName,
    }
});
```

The custom parts for each Lambda right now are its entry file and its environment variables, which makes sense, since each Lambda executes a different piece of code and needs different configuration. `emailService` gets a `shouldFail` flag so I can simulate failures on demand, while `registerService` gets `EMAIL_SERVICE_FUNCTION_NAME` so it knows which function to invoke directly. For now, I've only created the files and returned 200 responses, just so I can test that the architecture works.

#### API Gateway

Now that our Lambda functions are created, we can add API Gateway to access them, exposing them via a URL we can reach from a different source. But not every Lambda needs to be public. For example, as far as I can imagine, `emailService` doesn't need to be public. We can access it internally. So I'd need to give `registerService` invoke rights so it can call the service without an HTTP request.

```typescript
const api = new apigateway.RestApi(this, "CircuitApi");

api.root
    .addResource("register")
    .addMethod("POST", new apigateway.LambdaIntegration(registerService));
```

This piece of code creates the gateway and exposes our `register` endpoint via a URL. If we check API Gateway in the AWS console now, we should see our exposed Lambda. In the overview, it looks like this:
![apigateway](/assets/articles/circuit-breaker-pattern/gateway.png)

We can also give invoke rights to the Lambda we created using this:
```typescript
emailService.grantInvoke(registerService);
```

Now `registerService` can actually call `emailService` internally without an HTTP request.

#### DynamoDB Table

Now I also need the DynamoDB table that holds the circuit. The partition key is the circuit id, so the same table can hold more than one breaker later on if I add other flaky dependencies. For now there's only one.

```typescript
const dynamodbTable = new dynamodb.Table(this, "CircuitTable", {
    partitionKey: {
        name: "id",
        type: dynamodb.AttributeType.STRING,
    }
});

```

Then there's the question of who gets to touch that table. It's tempting to let every Lambda read the circuit and bail out early, but that spreads the breaker logic across the whole codebase. `emailService` is the one talking to the unreliable dependency, so it's the only one that needs to know. `registerService` just fires its event and moves on, exactly like before.

```typescript
dynamodbTable.grantReadWriteData(emailService);
```

That attaches the policies `emailService` needs to read and write the circuit.

### Implementation

Now we can start with the actual implementation. Earlier, when we created the Lambdas, we set an entry point for each one. That's where the deployed code will execute. I like to keep the handler code as minimal as possible, since a single function isn't a great place to hold all the Lambda logic. So I'll start by creating a `BaseHandler`.

```typescript
import { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { HttpError } from "./http-error";

export abstract class BaseHandler<TRequest, TResponse> {
	protected abstract validateRequest(body: TRequest, headers?: Record<string, string>): Promise<void> | void;
	protected abstract executeRequest(body: TRequest): Promise<TResponse>;
	protected abstract handleError(error: unknown): Promise<TResponse> | TResponse;

	public async execute(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {

		try {
			const rawBody = event.body;
			const body = JSON.parse(rawBody ?? "{}") as TRequest;

			await this.validateRequest(body, event.headers as Record<string, string>);

			const result = await this.executeRequest(body);
			return { statusCode: 200, body: JSON.stringify(result) };
		} catch (error) {
			const statusCode = error instanceof HttpError ? error.statusCode : 500;
			const body = await this.handleError(error);
			return { statusCode, body: JSON.stringify(body) };
		}
	}
}
```

And the `HttpError` it throws:
```typescript
export class HttpError extends Error {
    constructor(public readonly statusCode: number, message: string) {
        super(message);
        this.name = "HttpError";
    }
}
```

Every Lambda extends this, so I get the same structure across all of them. Three things worth pointing out:

- It's generic over `TRequest` and `TResponse`, the request and response interfaces you provide when you implement the class.
- `execute` is the only public method. `validateRequest`, `executeRequest` and `handleError` are all filled in by the subclass.
- Error handling sits at the `execute` level, so anything thrown inside `validateRequest` or `executeRequest` gets caught and turned into a response with the right status code.

Now, using this base class, we can implement the register handler. First we need two interfaces: the request body and the response body, which look like this:

```typescript
interface RegisterDTO {
    username: string;
    password: string;
}

interface RegisterResponseDTO {
    message?: string;
    status?: string;
}
```

And now we can wire the base handler up to a `RegisterHandler`:
```typescript
export class RegisterHandler extends BaseHandler<RegisterDTO, RegisterResponseDTO> {
    //...rest of the code will be here
}
```

This is a proof of concept, so the validation and execution can stay at a bare minimum:

```typescript
protected validateRequest(body: RegisterDTO, headers?: Record<string, string>): Promise<void> | void {
    if(!body.username || !body.password) {
        throw new HttpError(400, "username and password are required");
    }
}

protected executeRequest(body: RegisterDTO): Promise<RegisterResponseDTO> {
    await lambdaClient.send(new InvokeCommand({
        FunctionName: EMAIL_SERVICE_FUNCTION_NAME,
        InvocationType: "Event",
        Payload: JSON.stringify({ username: body.username }),
    }));

    return {
        message: 'success'
    };
}

protected handleError(error: unknown): RegisterResponseDTO | Promise<RegisterResponseDTO> {
    console.error(error)

    return error as RegisterResponseDTO;
}
```

The validation throws an `HttpError(400)` when the body is missing fields, and `BaseHandler` turns that into a 400 response without me writing any response handling here.

The interesting part is `executeRequest`. It sends an `InvokeCommand` to `EMAIL_SERVICE_FUNCTION_NAME`, the name we injected as an environment variable back in the CDK code. `InvocationType: "Event"` makes the call asynchronous, so `registerService` hands off the payload and returns straight away instead of waiting for the email to be sent. This is also the call that needs the `grantInvoke` from earlier, without it you get an access denied.

Calling the register endpoint now gives back:
![request](/assets/articles/circuit-breaker-pattern/request.png)

And on the Monitor tab of `emailService` there's an invocation that `registerService` triggered, even though it never waited for a response:
![invocation](/assets/articles/circuit-breaker-pattern/email-invoke.png)


With the wiring done, we can get to the circuit breaker itself. It needs a small utility class that reads and writes the circuit status in DynamoDB, so `emailService` can check whether it's allowed to run, and trip the breaker when the call fails.

```typescript
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';

const TABLE_NAME = process.env.CIRCUIT_STATUS_TABLE_NAME ?? 'CircuitStatus';

export class CircuitStatus {
    private readonly dynamodb: DynamoDBDocumentClient;
    private readonly circuitId: string;

    constructor(circuitId: string) {
        this.circuitId = circuitId;
        this.dynamodb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
    }

    public async status(): Promise<boolean> {
        const { Item } = await this.dynamodb.send(new GetCommand({
            TableName: TABLE_NAME,
            Key: { id: this.circuitId },
        }));

        if (!Item?.open) {
            return false;
        }

        return Item.retryAt > Date.now();
    }

    public async open(retryAfterMs: number): Promise<void> {
        const now = Date.now();

        await this.dynamodb.send(new PutCommand({
            TableName: TABLE_NAME,
            Item: {
                id: this.circuitId,
                open: true,
                openedAt: now,
                retryAt: now + retryAfterMs,
            },
        }));
    }
}
```

`status()` reads the item and returns `false` when there's nothing there or the circuit isn't open, which means the call can go through. When it is open it compares `retryAt` to the current time, so the cooldown expires on its own and nobody has to reset anything by hand. `open()` does the opposite, it writes the circuit down as open with the time it tripped and the time it's allowed to try again.

Now `CircuitStatus` goes into the email handler:

```typescript
import { CircuitStatus } from "../utils/circuit.util";
import { BaseHandler } from "./base-handler";
import { HttpError } from "./http-error";

const CIRCUIT_ID = "email-service";
const RETRY_AFTER_MS = 30_000;

interface EmailDTO {
    username: string;
}

interface EmailResponseDTO {
    message?: string;
}

export class EmailHandler extends BaseHandler<EmailDTO, EmailResponseDTO> {
    protected async validateRequest(body: EmailDTO): Promise<void> {
        const circuitStatus = new CircuitStatus(CIRCUIT_ID);
        const isOpen = await circuitStatus.status();

        if (isOpen) {
            throw new HttpError(503, "email circuit is open, try again later");
        }
    }

    protected async executeRequest(body: EmailDTO): Promise<EmailResponseDTO> {
        const shouldFail = process.env.shouldFail === "true";

        if (shouldFail) {
            const circuitStatus = new CircuitStatus(CIRCUIT_ID);
            await circuitStatus.open(RETRY_AFTER_MS);

            throw new HttpError(502, "failed to send email");
        }

        return {
            message: "success"
        };
    }

    protected handleError(error: unknown): EmailResponseDTO | Promise<EmailResponseDTO> {
        console.error(error);

        return { message: error instanceof Error ? error.message : "unknown error" };
    }
}

```

This is where both halves of the pattern show up. `validateRequest` reads the circuit before anything else happens, and throws a 503 if it's open, so a tripped breaker means the third party never gets called at all. `executeRequest` is the other half: when `shouldFail` is set it trips the breaker for `RETRY_AFTER_MS` and throws a 502.

`shouldFail` is my stand-in for a dependency that's actually down. A real integration would trip the breaker in a `catch` around the HTTP call instead, but an environment variable I can toggle from the console is much easier to demo.


### Testing the flow

Time to break it on purpose. I set `shouldFail` to `true` on `emailService` straight from the console, no redeploy needed:
![env-var](/assets/articles/circuit-breaker-pattern/env-var.png)

Calling the register endpoint again runs the same path as before, except `executeRequest` now sees the flag, calls `circuitStatus.open(RETRY_AFTER_MS)` and throws. Over in DynamoDB the breaker has written itself down as open, with the timestamp it tripped at and the one it's allowed to retry at:
![dynamodb-update](/assets/articles/circuit-breaker-pattern/dynamodb-update.png)

From here until `retryAt`, nothing gets past `validateRequest`. It reads the circuit, sees it open and throws a 503 immediately, so the mocked service isn't touched at all. Thirty seconds later `status()` starts returning `false` again and the breaker closes by itself, no manual reset and no redeploy.

The obvious gap is the Half-Open state I described at the top. This version jumps straight from Open back to Closed when the timer runs out, instead of letting one probe request decide whether the dependency is really back. It also trips on a single failure, which is far too aggressive for anything real, a threshold of a few failures in a window would make more sense. Both are worth adding, but this post is long enough as it is.