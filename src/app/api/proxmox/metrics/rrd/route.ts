import { NextResponse } from "next/server";
import { getProxmoxClient, jsonError } from "@/lib/proxmox-server";
import type { RrdTimeframe } from "@/lib/proxmox-types";

export const dynamic = "force-dynamic";

const ALLOWED_TIMEFRAMES = new Set<RrdTimeframe>([
  "hour",
  "day",
  "week",
  "month",
  "year",
]);

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const rawTf = (searchParams.get("timeframe") || "hour") as RrdTimeframe;
    const timeframe: RrdTimeframe = ALLOWED_TIMEFRAMES.has(rawTf) ? rawTf : "hour";

    const proxmox = getProxmoxClient();
    const data = await proxmox.getNodeRrdData(timeframe);
    return NextResponse.json({ timeframe, data });
  } catch (err) {
    return jsonError(err);
  }
}
