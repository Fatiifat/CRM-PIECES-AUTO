import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";

const visite = async (url: string, headers: Record<string, string>) => {
  const r = await middleware(new NextRequest(url, { headers }));
  return [r.status, r.headers.get("location")];
};

describe("Visiteur non connecté", () => {
  it("derrière Caddy : renvoyé vers la connexion à l'adresse publique, jamais localhost", async () => {
    const h = { host: "crm.exemple.fr", "x-forwarded-host": "crm.exemple.fr", "x-forwarded-proto": "https" };
    expect(await visite("https://localhost:3000/commandes", h)).toEqual([307, "https://crm.exemple.fr/connexion"]);
  });
  it("en local, sans Caddy : reste en local", async () => {
    expect(await visite("http://localhost:3000/", { host: "localhost:3000" })).toEqual([307, "http://localhost:3000/connexion"]);
  });
  it("les API répondent 401", async () => {
    expect(await visite("http://localhost:3000/api/vente?q=x", { host: "localhost:3000" })).toEqual([401, null]);
  });
});