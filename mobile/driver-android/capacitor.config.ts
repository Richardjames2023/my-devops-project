import type { CapacitorConfig } from "@capacitor/cli";

const agentWorkspaceUrl = process.env.CLICKCLICKBUY_AGENT_URL?.trim();

const config: CapacitorConfig = {
  appId: "com.clickclickbuy.driver",
  appName: "ClickClickBuy Driver",
  webDir: "www",
  bundledWebRuntime: false,
  ...(agentWorkspaceUrl
    ? {
        server: {
          url: agentWorkspaceUrl,
          cleartext: false,
        },
      }
    : {}),
};

export default config;
