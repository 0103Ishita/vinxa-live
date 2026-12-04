
import { NextResponse } from "next/server";

export async function POST() {
  try {
    const apiKey = process.env.DEEPGRAM_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "Deepgram API key is not configured." },
        { status: 500 }
      );
    }

    const response = await fetch(
      "https://api.deepgram.com/v1/auth/grant",
      {
        method: "POST",
        headers: {
          Authorization: `Token ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ttl_seconds: 60,
        }),
      }
    );

    const responseText = await response.text();

    let data: any = {};

    try {
      data = responseText ? JSON.parse(responseText) : {};
    } catch {
      console.error("Invalid Deepgram response:", responseText);
    }

    if (!response.ok) {
      console.error("Deepgram token error:", response.status, data);

      return NextResponse.json(
        { error: "Deepgram token request failed." },
        { status: response.status }
      );
    }

    if (!data.access_token) {
      return NextResponse.json(
        { error: "Deepgram did not return an access token." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      token: data.access_token,
      expiresIn: data.expires_in,
    });
  } catch (error) {
    console.error("Temporary token generation failed:", error);

    return NextResponse.json(
      { error: "Temporary token generation failed." },
      { status: 500 }
    );
  }
}
