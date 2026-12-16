import { NextRequest, NextResponse } from "next/server";
import { checkForUpdate } from "@/lib/github";

export const runtime = "nodejs";
export const revalidate = 120;

/**
 * Desktop / TV clients call this to see if a newer install exists on GitHub.
 *
 * Query:
 *   version   required  e.g. 0.1.0 or v0.1.0
 *   platform  optional  darwin | darwin-arm64 | darwin-x64 | linux | windows | webos
 *   prerelease optional 1|true to include prereleases
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const version = params.get("version") || params.get("current") || "";
  const platform = params.get("platform");
  const includePrerelease =
    params.get("prerelease") === "1" || params.get("prerelease") === "true";

  if (!version.trim()) {
    return NextResponse.json(
      {
        ok: false,
        error: "Missing required query param: version",
        example: "/api/updates/check?version=0.1.0&platform=darwin",
      },
      {
        status: 400,
        headers: { "Access-Control-Allow-Origin": "*" },
      },
    );
  }

  try {
    const result = await checkForUpdate({
      currentVersion: version,
      platform,
      includePrerelease,
    });

    return NextResponse.json(
      {
        ok: true,
        ...result,
        install: result.download
          ? {
              url: result.download.downloadUrl,
              name: result.download.name,
              size: result.download.size,
              platform: result.download.platform,
            }
          : null,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=120, stale-while-revalidate=600",
          "Access-Control-Allow-Origin": "*",
        },
      },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { ok: false, error: message },
      {
        status: 502,
        headers: { "Access-Control-Allow-Origin": "*" },
      },
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}
