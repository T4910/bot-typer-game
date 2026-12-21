import { DEFAULT_PORT } from "@bot-typer/protocol";
import { createServer } from "./server";

const port = Number(process.env.PORT ?? DEFAULT_PORT);
await createServer().listen(port);
console.log(`Bot Typer server listening on port ${port}`);
