import type { Mode } from "./office/database.ts";

export const host = "127.0.0.1";
export const port = 4747;
export const demoPort = 4748;
export const devPort = 5173;

export const loginPath = "/giris";

export const portFor = (mode: Mode) => (mode === "demo" ? demoPort : port);
