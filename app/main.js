import fs from "fs";
import { execSync } from "child_process";
import OpenAI from "openai";

function handleRead({ file_path }) {
  try {
    return fs.readFileSync(file_path, "utf8");
  } catch (err) {
    return `Error reading file: ${err.message}`;
  }
}

function handleWrite({ file_path, content }) {
  try {
    fs.writeFileSync(file_path, content, "utf8");
    return `Successfully wrote to file: ${file_path}`;
  } catch (err) {
    return `Error writing file: ${err.message}`;
  }
}

function handleBash({ command }) {
  try {
    return execSync(command, { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  } catch (err) {
    return err.stdout || err.stderr || err.message;
  }
}

const toolHandlers = { Read: handleRead, Write: handleWrite, Bash: handleBash };

const tools = [
  {
    type: "function",
    function: {
      name: "Read",
      description: "Read and return the contents of a file",
      parameters: {
        type: "object",
        required: ["file_path"],
        properties: {
          file_path: { type: "string", description: "The path to the file to read" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "Write",
      description: "Write content to a file",
      parameters: {
        type: "object",
        required: ["file_path", "content"],
        properties: {
          file_path: { type: "string", description: "The path of the file to write to" },
          content: { type: "string", description: "The content to write to the file" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "Bash",
      description: "Execute a shell command",
      parameters: {
        type: "object",
        required: ["command"],
        properties: {
          command: { type: "string", description: "The command to execute" },
        },
      },
    },
  },
];

function executeToolCall(call) {
  const { name, arguments: rawArgs } = call.function;
  const args = JSON.parse(rawArgs);
  const handler = toolHandlers[name];
  const content = handler ? handler(args) : `Unknown tool: ${name}`;
  return { role: "tool", tool_call_id: call.id, content };
}

async function main() {
  const [, , flag, prompt] = process.argv;
  const apiKey = process.env.OPENROUTER_API_KEY;
  const baseURL = process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1";

  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not set");
  }
  if (flag !== "-p" || !prompt) {
    throw new Error("error: -p flag is required");
  }

  const client = new OpenAI({ apiKey, baseURL });
  const messages = [{ role: "user", content: prompt }];

  while (true) {
    const response = await client.chat.completions.create({
      model: "anthropic/claude-haiku-4.5",
      messages,
      tools,
    });

    const { message } = response.choices[0];
    messages.push(message);

    if (!message.tool_calls?.length) {
      if (message.content) {
        console.log(message.content);
      }
      break;
    }

    for (const call of message.tool_calls) {
      messages.push(executeToolCall(call));
    }
  }
}

main();
