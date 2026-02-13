import fs from "fs";
import { execSync } from "child_process";
import OpenAI from "openai";

async function main() {
  const [, , flag, prompt] = process.argv;
  const apiKey = process.env.OPENROUTER_API_KEY;
  const baseURL =
    process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1";

  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not set");
  }
  if (flag !== "-p" || !prompt) {
    throw new Error("error: -p flag is required");
  }

  const client = new OpenAI({
    apiKey: apiKey,
    baseURL: baseURL,
  });

  const tools = [
    {
      type: "function",
      function: {
        name: "Read",
        description: "Read and return the contents of a file",
        parameters: {
          type: "object",
          properties: {
            file_path: {
              type: "string",
              description: "The path to the file to read",
            },
          },
          required: ["file_path"],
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
            file_path: {
              type: "string",
              description: "The path of the file to write to",
            },
            content: {
              type: "string",
              description: "The content to write to the file",
            },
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
            command: {
              type: "string",
              description: "The command to execute",
            },
          },
        },
      },
    },
  ];

  const messages = [{ role: "user", content: prompt }];

  while (true) {
    const response = await client.chat.completions.create({
      model: "anthropic/claude-haiku-4.5",
      messages,
      tools,
    });

    const choice = response.choices[0];
    const message = choice.message;
    messages.push(message);

    const toolCalls = message.tool_calls;
    if (!toolCalls || toolCalls.length === 0) {
      // No tool calls — print final response and exit
      if (message.content) {
        console.log(message.content);
      }
      break;
    }

    // Execute each tool call and append results
    for (const call of toolCalls) {
      const fn = call.function;
      let result;
      if (fn.name === "Read") {
        const filePath = JSON.parse(fn.arguments).file_path;
        try {
          result = fs.readFileSync(filePath, "utf8");
        } catch (err) {
          result = `Error reading file: ${err.message}`;
        }
      } else if (fn.name === "Write") {
        const args = JSON.parse(fn.arguments);
        const filePath = args.file_path;
        const content = args.content;
        try {
          fs.writeFileSync(filePath, content, "utf8");
          result = `Successfully wrote to file: ${filePath}`;
        } catch (err) {
          result = `Error writing file: ${err.message}`;
        }
      } else if (fn.name === "Bash") {
        const command = JSON.parse(fn.arguments).command;
        try {
          result = execSync(command, { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
        } catch (err) {
          result = err.stdout || err.stderr || err.message;
        }
      } else {
        result = `Unknown tool: ${fn.name}`;
      }
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: result,
      });
    }
  }
}

main();
