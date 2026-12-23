import type { Hono } from "hono";
import { google } from "googleapis";
import { logger } from "../core/logger.js";
import type { AdminDeps } from "./admin-helpers.js";
import { verifyState } from "../core/oauth-state.js";
import { sendTelegramText } from "../core/telegram-client.js";
import { escapeHtml } from "./html-escape.js";
import { oauthPageHeaders } from "./oauth-page-headers.js";

function getYouTubeOAuth2Client(clientId: string, clientSecret: string, redirectUri: string) {
  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

/** Reads the unsigned payload only to pick which account's secret verifies the state. */
function readStateHint(state: string): { channelId: string; accountId: string } | null {
  try {
    const parsed = JSON.parse(Buffer.from(state.split(".")[0]!, "base64url").toString("utf8")) as Record<string, unknown>;
    return typeof parsed.channelId === "string" && typeof parsed.accountId === "string"
      ? { channelId: parsed.channelId, accountId: parsed.accountId }
      : null;
  } catch {
    return null;
  }
}

/**
 * Public route. Google sends the browser here on redirect, with neither an
 * Authorization header nor an Origin, so it must NOT sit behind the admin auth
 * middleware — otherwise every consent ends on a 401/403 and the token is never
 * stored. Register it on the root app, not on the guarded admin sub-app.
 */
export function registerYouTubeOAuthCallbackRoute(app: Hono, deps: AdminDeps): void {
  const { repository, secretStore, resolver } = deps;

  app.get("/oauth/callback", oauthPageHeaders, async (c) => {
    const adminId = "system";
    const code = c.req.query("code");
    const state = c.req.query("state");
    const error = c.req.query("error");

    if (error) {
      logger.warn({ adminId, error }, "OAuth callback error");
      return c.text(`OAuth Error: ${error}`, 400);
    }

    if (!code || !state) {
      logger.warn({ adminId }, "OAuth callback missing code or state");
      return c.text("Missing code or state parameter", 400);
    }

    try {
      const hint = readStateHint(state);
      const bundle = hint ? await repository.getBundle(hint.channelId) : undefined;
      const youtubeAccount = bundle?.publishingAccounts.find((a) => a.id === hint?.accountId && a.provider === "youtube");
      const stateData = youtubeAccount?.clientSecret
        ? verifyState<{ channelId: string; accountId: string; redirectUri: string }>(state, youtubeAccount.clientSecret)
        : null;
      if (!bundle || !youtubeAccount || !stateData) {
        logger.error({ adminId }, "OAuth state signature invalid or unknown account");
        return c.text("Invalid state parameter", 400);
      }

      const { channelId, accountId, redirectUri } = stateData;

      if (!youtubeAccount.clientId || !youtubeAccount.clientSecret) {
        return c.text("YouTube account not found or missing credentials", 404);
      }

      const oauth2Client = getYouTubeOAuth2Client(youtubeAccount.clientId, youtubeAccount.clientSecret, redirectUri);
      const { tokens } = await oauth2Client.getToken(code);

      if (!tokens.refresh_token) {
        logger.warn({ adminId, channelId, accountId }, "No refresh token received - user may have already granted consent");
        return c.text("No refresh token received. Please revoke access in Google account settings and try again.", 400);
      }

      const encryptedToken = secretStore.encryptToken(channelId, accountId, tokens.refresh_token);

      await repository.updatePublishingAccount(accountId, {
        encryptedToken,
        clientId: youtubeAccount.clientId,
        clientSecret: youtubeAccount.clientSecret,
        updatedAt: new Date().toISOString(),
      });

      try {
        const resolved = await resolver.resolveRunConfig(`notify-${channelId}`, channelId);
        if (resolved.telegramAccount?.token && resolved.telegramAccount?.accountIdentifier) {
          const message = `✅ <b>Token do YouTube atualizado com sucesso!</b>\n\nCanal: ${escapeHtml(resolved.channel.name)}\nConta: ${escapeHtml(youtubeAccount.label)}\n\nAgora os uploads para o YouTube devem funcionar normalmente.`;
          await sendTelegramText(resolved.telegramAccount.token, resolved.telegramAccount.accountIdentifier, message);
        }
      } catch (notifyError) {
        logger.warn({ error: notifyError }, "Failed to send Telegram notification");
      }

      return c.html(`
        <html>
          <head><title>YouTube Auth Success</title></head>
          <body style="font-family: sans-serif; text-align: center; padding: 50px;">
            <h1>✅ Autenticação Concluída!</h1>
            <p>O token do YouTube foi atualizado com sucesso.</p>
            <p>Canal: ${escapeHtml(bundle.channel.name)}</p>
            <p>Conta: ${escapeHtml(youtubeAccount.label)}</p>
            <p>Agora os uploads para o YouTube devem funcionar normalmente.</p>
            <p>Você pode fechar esta aba.</p>
          </body>
        </html>
      `);
    } catch (err) {
      logger.error({ adminId, error: err }, "OAuth callback failed");
      // The detail stays in the log: this route is public and the message can
      // carry googleapis or database internals.
      return c.text("Authentication failed", 500);
    }
  });
}
