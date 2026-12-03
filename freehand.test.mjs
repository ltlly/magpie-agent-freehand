import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { agent, connect, own } from "./freehand.agent.js"

const gateway = {
  url: "http://127.0.0.1:3425",
  v1: "http://127.0.0.1:3425/v1",
  key: "synthetic-magpie-freehand",
}

test("declares Freehand metadata, launch env, effort, WSL, and Library paths", () => {
  expect(agent).toMatchObject({
    id: "freehand",
    name: "Freehand",
    bin: "freehand",
    dir: "~/.freehand",
    config: "~/.freehand/config.json",
    format: "json",
    model: "model",
    effort: true,
    wsl: true,
    launch: {
      env: { MAGPIE_FREEHAND_API_KEY: "{key}" },
      plain: ["login", "logout", "doctor", "gc", "update", "--version", "--help", "-h"],
    },
    library: {
      instructions: "~/.freehand/AGENTS.md",
      skills: "~/.freehand/skills",
    },
  })
  expect(agent.launch.model).toBeUndefined()
  expect(agent.prefix).toBeUndefined()
  expect(agent.library.mcp).toBeUndefined()
})

test("ships a single import-free moejs agent with matching inline SVG icon", () => {
  const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"))
  const source = readFileSync(new URL(pkg.magpie.agent, import.meta.url), "utf8")
  const icon = readFileSync(new URL("./icon.svg", import.meta.url))
  const expectedUri = "data:image/svg+xml;base64," + icon.toString("base64")

  expect(pkg.magpie.agent).toBe("./freehand.agent.js")
  expect(pkg.magpie.icon).toBe(expectedUri)
  expect(agent.icon).toBe(expectedUri)
  expect(pkg.main).toBeUndefined()
  expect(pkg.dependencies).toBeUndefined()
  expect(pkg.files).toEqual(["freehand.agent.js", "icon.svg", "README.md", "LICENSE"])
  expect(source).not.toMatch(/\bimport\s*(?:["'{*]|\()/)
})

test("routes all models through OpenAI Responses API by default and disables Freehand gateway splitting", () => {
  const out = connect({
    gateway,
    model: { id: "anthropic/claude-opus-5-5", context: 1000000, output: 64000 },
  })
  expect(out).toEqual({
    provider: "openai-responses",
    api_base: "http://127.0.0.1:3425/v1",
    api_key_env: "MAGPIE_FREEHAND_API_KEY",
    auth: "api_key",
    gateway: null,
    context_window: 1000000,
  })
  expect(Object.values(out)).not.toContain(gateway.key)
  expect(out).not.toHaveProperty("max_output_tokens")
})

test("omits context_window when the model context is missing or non-positive", () => {
  for (const model of [undefined, {}, { id: "group/sota", context: 0 }, { id: "group/sota", context: -1 }, { id: "group/sota", context: 123.5 }]) {
    const out = connect({ gateway, model })
    expect(out).toEqual({
      provider: "openai-responses",
      api_base: "http://127.0.0.1:3425/v1",
      api_key_env: "MAGPIE_FREEHAND_API_KEY",
      auth: "api_key",
      gateway: null,
    })
  }
})

test("rejects missing or invalid gateway.v1 URLs", () => {
  for (const bad of [undefined, {}, { v1: "" }, { v1: "ftp://127.0.0.1:3425/v1" }, { v1: "not-a-url" }]) {
    expect(() => connect({ gateway: bad })).toThrow()
  }
})

test("identifies Freehand's own non-Magpie model and hides Magpie-wired entries", () => {
  expect(own({ config: { provider: "openai-responses" }, model: "gpt-6.1-sol" })).toEqual([
    { value: "gpt-6.1-sol", model: "gpt-6.1-sol", direct: "OpenAI" },
  ])
  expect(own({ config: { provider: "anthropic" }, model: "claude-opus-5-5" })).toEqual([
    { value: "claude-opus-5-5", model: "claude-opus-5-5", direct: "Anthropic" },
  ])
  expect(own({ config: { provider: "openai-chat" }, model: "gemini-4-neon" })).toEqual([
    { value: "gemini-4-neon", model: "gemini-4-neon", direct: "Google" },
  ])
  expect(own({ config: { provider: "openai-responses", api_key_env: "MAGPIE_FREEHAND_API_KEY" }, model: "group/sota" })).toEqual([])
  expect(own({ config: {}, model: "" })).toEqual([])
})
