// retell.js — npm test | npm run call | npm run phone

import crypto from "node:crypto";
import http from "node:http";
import { config as loadEnv } from "dotenv";
import Retell from "retell-sdk";

loadEnv();

const RETELL_API_KEY = process.env.RETELL_API_KEY ?? "";
const TEST_PHONE = process.env.TEST_PHONE_NUMBER ?? "+919826008783";
const AGENT_ID = process.env.RETELL_AGENT_ID ?? "";
const FROM_NUMBER = process.env.RETELL_FROM_NUMBER ?? "";
const PORT = Number(process.env.PORT ?? 3333);

const FIXERR_LOOKUP_URL = "https://fixerr.io/api/voice/lookup";
const FIXERR_TICKETS_URL = "https://fixerr.io/api/voice/tickets";
const FIXERR_WEBHOOK_URL = "https://fixerr.io/api/voice/webhook";

// Retell dashboard → Functions (enable "Payload: args only" for caller_lookup)
const CALLER_LOOKUP_SCHEMA = {
  name: "caller_lookup",
  url: FIXERR_LOOKUP_URL,
  method: "POST",
  parameters: {
    type: "object",
    properties: { phoneNumber: { type: "string" } },
    required: ["phoneNumber"],
  },
};

const CREATE_TICKET_SCHEMA = {
  name: "create_ticket",
  url: FIXERR_TICKETS_URL,
  method: "POST",
  parameters: {
    type: "object",
    properties: {
      phoneNumber: { type: "string" },
      propertyId: { type: "integer" },
      problem: { type: "string" },
      callerName: { type: "string" },
      category: {
        type: "string",
        enum: ["PLUMBING", "ELECTRICAL", "HVAC", "APPLIANCE", "LOCKSMITH", "GENERAL", "OTHER"],
      },
      urgency: { type: "string", enum: ["LOW", "MEDIUM", "HIGH", "EMERGENCY"] },
    },
    required: ["phoneNumber", "propertyId", "problem", "category"],
  },
};

const CREATE_TICKET_EXAMPLE = {
  phoneNumber: TEST_PHONE,
  propertyId: 123,
  problem: "Hot water not working in the ensuite",
  callerName: "Raihan",
  category: "PLUMBING",
  urgency: "HIGH",
};

function getClient() {
  if (!RETELL_API_KEY) throw new Error("Set RETELL_API_KEY in .env");
  return new Retell({ apiKey: RETELL_API_KEY });
}

async function resolveAgentId(client) {
  if (AGENT_ID) return AGENT_ID;
  const agents = await client.agent.list();
  if (!agents.length) throw new Error("No agents in Retell dashboard");
  console.log(`Using agent: ${agents[0].agent_name} (${agents[0].agent_id})`);
  return agents[0].agent_id;
}

function sampleCall(overrides = {}) {
  return {
    call_id: "test_call_" + crypto.randomBytes(8).toString("hex"),
    call_type: "phone_call",
    from_number: TEST_PHONE,
    to_number: FROM_NUMBER || "+12495075008",
    direction: "inbound",
    agent_id: AGENT_ID || "agent_your_id_here",
    call_status: "ongoing",
    start_timestamp: Date.now(),
    transcript: "Agent: Hi, thanks for calling Fixerr...",
    ...overrides,
  };
}

function buildFunctionPayload(name, args) {
  return { name, call: sampleCall(), args };
}

function signPayload(rawBody) {
  if (!RETELL_API_KEY) return "(set RETELL_API_KEY in .env)";
  return Retell.sign(rawBody, RETELL_API_KEY);
}

const CALL_FLOW = `
Fixerr E2E flow:
  1. Greet
  2. caller_lookup(phone) → property + role
  3. Confirm property with caller
  4. Ask issue + category + urgency + name
  5. create_ticket → read reference
  6. Anything else? → thank you → end_call

See FLOW.md + agent-prompt.txt for full setup.
`;

async function runFlow() {
  console.log(CALL_FLOW);
  console.log("Agent prompt: agent-prompt.txt (paste into Retell dashboard)\n");
}

async function runSimulate() {
  console.log("\n⚠️  Simulation only — no call placed. Use: npm run call\n");
  console.log(CALL_FLOW);
  console.log("Test caller:", TEST_PHONE);
  console.log("\nSchemas:", JSON.stringify({ caller_lookup: CALLER_LOOKUP_SCHEMA, create_ticket: CREATE_TICKET_SCHEMA }, null, 2));

  const lookup = buildFunctionPayload("caller_lookup", { phoneNumber: TEST_PHONE });
  const lookupRaw = JSON.stringify(lookup);
  console.log("\ncaller_lookup →", FIXERR_LOOKUP_URL);
  console.log("args:", JSON.stringify(lookup.args));
  console.log("X-Retell-Signature:", signPayload(lookupRaw));

  const ticketArgs = { ...CREATE_TICKET_EXAMPLE, phoneNumber: TEST_PHONE };
  const ticket = buildFunctionPayload("create_ticket", ticketArgs);
  const ticketRaw = JSON.stringify(ticket);
  console.log("\ncreate_ticket →", FIXERR_TICKETS_URL);
  console.log("args:", JSON.stringify(ticketArgs, null, 2));
  console.log("X-Retell-Signature:", signPayload(ticketRaw));

  const webhook = {
    event: "call_analyzed",
    call: { ...sampleCall(), end_timestamp: Date.now(), disconnection_reason: "user_hangup" },
  };
  const webhookRaw = JSON.stringify(webhook);
  console.log("\nwebhook →", FIXERR_WEBHOOK_URL);
  console.log(JSON.stringify(webhook, null, 2));
  console.log("X-Retell-Signature:", signPayload(webhookRaw));

  if (RETELL_API_KEY) {
    console.log("\nSignature verify:", Retell.verify(lookupRaw, RETELL_API_KEY, signPayload(lookupRaw)) ? "OK" : "FAIL");
  }
  console.log("\nDone.\n");
}

const WEB_CALL_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Retell Voice Test</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 480px; margin: 60px auto; text-align: center; }
    button { font-size: 18px; padding: 14px 28px; cursor: pointer; border-radius: 8px; border: none; background: #111; color: #fff; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    #status { margin-top: 20px; color: #555; min-height: 24px; }
  </style>
</head>
<body>
  <h1>Retell Voice Test</h1>
  <p>Talk to your AI agent via browser mic &amp; speakers.</p>
  <button id="start">Start call</button>
  <button id="stop" disabled style="margin-left:8px;background:#c00">End call</button>
  <p id="status">Click Start call — allow microphone when prompted.</p>
  <script type="module">
    import { RetellWebClient } from "https://esm.sh/retell-client-js-sdk@2.0.8";
    const retell = new RetellWebClient();
    const startBtn = document.getElementById("start");
    const stopBtn = document.getElementById("stop");
    const status = document.getElementById("status");
    retell.on("call_started", () => { status.textContent = "Connected — speak now!"; });
    retell.on("call_ended", () => { status.textContent = "Call ended."; startBtn.disabled = false; stopBtn.disabled = true; });
    retell.on("error", (e) => { status.textContent = "Error: " + (e.message || e); });
    startBtn.onclick = async () => {
      startBtn.disabled = true;
      status.textContent = "Starting...";
      try {
        const res = await fetch("/start-call", { method: "POST" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || res.statusText);
        await retell.startCall({ accessToken: data.access_token });
        stopBtn.disabled = false;
      } catch (e) {
        status.textContent = "Failed: " + e.message;
        startBtn.disabled = false;
      }
    };
    stopBtn.onclick = () => { retell.stopCall(); stopBtn.disabled = true; };
  </script>
</body>
</html>`;

async function runWebCall() {
  const client = getClient();
  const agentId = await resolveAgentId(client);

  http.createServer(async (req, res) => {
    if (req.method === "GET" && req.url === "/") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(WEB_CALL_HTML);
      return;
    }
    if (req.method === "POST" && req.url === "/start-call") {
      try {
        const call = await client.call.createWebCall({
          agent_id: agentId,
          retell_llm_dynamic_variables: { caller_phone: TEST_PHONE },
        });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ access_token: call.access_token, call_id: call.call_id }));
      } catch (err) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: err.message }));
      }
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  }).listen(PORT, () => {
    console.log(`\n🎙️  http://localhost:${PORT} — click Start call\n`);
  });
}

async function runPhoneCall() {
  const client = getClient();
  const agentId = await resolveAgentId(client);

  if (!FROM_NUMBER) {
    console.error("\n❌ Set RETELL_FROM_NUMBER in .env\n");
    process.exit(1);
  }

  console.log(`\n📞 Calling ${TEST_PHONE} from ${FROM_NUMBER}...\n`);
  const call = await client.call.createPhoneCall({
    from_number: FROM_NUMBER,
    to_number: TEST_PHONE,
    override_agent_id: agentId,
  });
  console.log("Call:", call.call_id, call.call_status, "\n");
}

const cmd = process.argv[2] ?? "simulate";
const handlers = {
  simulate: runSimulate,
  test: runSimulate,
  flow: runFlow,
  call: runWebCall,
  web: runWebCall,
  phone: runPhoneCall,
};

const handler = handlers[cmd];
if (!handler) {
  console.error("Usage: node retell.js [simulate|flow|call|phone]");
  process.exit(1);
}

handler().catch((err) => {
  console.error("Error:", err.message);
  process.exit(1);
});
