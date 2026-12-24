import { defineMiddleware } from "astro:middleware";
import { keepName } from "./lib/keep-name.mjs";

export const onRequest = defineMiddleware(async (_context, next) => {
  const response = await next();
  if (!response.headers.get("content-type")?.startsWith("text/html")) return response;
  return new Response(keepName(await response.text()), response);
});
