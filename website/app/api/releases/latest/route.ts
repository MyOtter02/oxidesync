import { NextRequest, NextResponse } from "next/server";
import { fetchLatestRelease, repoConfig } from "@/lib/github";

export const runtime = "nodejs";
export const revalidate = 120;

export async function GET(request: NextRequest) {
  const includePrerelease =
    request.nextUrl.searchParams.get("prerelease") === "1" ||
    request.nextUrl.searchParams.get("prerelease") === "true";

  try {
    const release = await fetchLatestRelease(includePrerelease);
    const { owner, repo } = repoConfig();

    if (!release) {
      return NextResponse.json(
        {
          ok: true,
          release: null,
          repository: `https://github.com/${owner}/${repo}`,
          releasesUrl: `https://github.com/${owner}/${repo}/releases`,
          message: "No published releases yet.",
        },
        {
          headers: {
            "Cache-Control": "public, s-maxage=120, stale-while-revalidate=600",
            "Access-Control-Allow-Origin": "*",
          },
        },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        release,
        repository: `https://github.com/${owner}/${repo}`,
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
