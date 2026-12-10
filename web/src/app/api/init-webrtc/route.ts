import dotenv from "dotenv";
import { InferenceHTTPClient, WorkflowError } from "@roboflow/inference-sdk";
import path from "node:path";

dotenv.config({ path: path.resolve(process.cwd(), "../.env") });

const WORKSPACE_NAME = "fayyadhs-workspace";
const WORKFLOW_ID =
  "deeplearning-faec0-1-yolo26n-t1-vdeeplearning-faec0-1-yolo26n-t1-logic";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ message: "Origin tidak diizinkan." }, { status: 403 });
  }

  const apiKey = process.env.ROBOFLOW_API_KEY;
  if (!apiKey) {
    return Response.json(
      { message: "ROBOFLOW_API_KEY belum diatur di file .env proyek." },
      { status: 503 },
    );
  }

  try {
    const body = await request.json();
    const offer = body?.offer;
    if (!offer || typeof offer.sdp !== "string" || offer.type !== "offer") {
      return Response.json({ message: "WebRTC offer tidak valid." }, { status: 400 });
    }

    const client = InferenceHTTPClient.init({
      apiKey,
      serverUrl: "https://serverless.roboflow.com",
    });
    const answer = await client.initializeWebrtcWorker({
      offer,
      workspaceName: WORKSPACE_NAME,
      workflowId: WORKFLOW_ID,
      config: {
        imageInputName: "image",
        streamOutputNames: [],
        dataOutputNames: ["predictions"],
        processingTimeout: 3600,
        requestedPlan: "webrtc-gpu-medium",
        requestedRegion: "us",
      },
    });
    return Response.json(answer);
  } catch (error) {
    if (error instanceof WorkflowError) {
      return Response.json(error.errorData, { status: error.statusCode });
    }
    return Response.json(
      { message: "Gagal menginisialisasi stream Roboflow." },
      { status: 502 },
    );
  }
}
