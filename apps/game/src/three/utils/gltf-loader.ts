import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader, type KTX2LoaderWorkerConfig } from "three/addons/loaders/KTX2Loader.js";
import { LoadingManager, type Texture } from "three";
import { beginModelPreparation } from "../model-preparation";
import type { RendererSurfaceLike } from "../renderer-backend";
import { currentModelUrls, modelPath, modelUrl, readDeployedModelUrls } from "./model-url";
import { lateLoads } from "@/utils/late-loads";

async function loadProceduralGltf(path: string): Promise<GLTF | null> {
  if (!path.startsWith("procedural:")) return null;
  const { resolveProceduralModel } = await lateLoads.load(() => import("../structures/procedural-model-resolver"));
  return resolveProceduralModel(path);
}

type KtxRenderer = Parameters<KTX2Loader["detectSupport"]>[0];

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath("/draco/1.5.7-64mb/");

const preloadWouldOutliveTheTest = typeof process !== "undefined" && process.env?.VITEST === "true";
if (!preloadWouldOutliveTheTest) {
  dracoLoader.preload();
}

const ktx2Loader = new KTX2Loader().setTranscoderPath("/basis-v3/").setWorkerLimit(2);

const MODEL_SILENCE_LIMIT_MS = 20_000;

let lastModelByteAt = 0;

function whenModelsFallSilent(manager: LoadingManager, onSilence: () => void): () => void {
  const askedAt = Date.now();
  const untilSilent = () => Math.max(askedAt, lastModelByteAt) + MODEL_SILENCE_LIMIT_MS - Date.now();
  const check = () => (untilSilent() > 0 ? wait() : onSilence());
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    timer = setTimeout(check, untilSilent());
  };
  const stop = () => clearTimeout(timer);
  manager.onProgress = stop;
  wait();
  return stop;
}

/** One load of one model: its own manager sees every file it fetches, the glTF's buffers and images included. */
function attemptLoader(): { loader: GLTFLoader; manager: LoadingManager; failed: () => boolean } {
  const manager = new LoadingManager();
  manager.setURLModifier(modelUrl);
  let failed = false;
  manager.onError = () => {
    failed = true;
  };
  const loader = new GLTFLoader(manager)
    .setDRACOLoader(dracoLoader)
    .setMeshoptDecoder(MeshoptDecoder)
    .setKTX2Loader(ktx2Loader);
  return { loader, manager, failed: () => failed };
}

/**
 * The game's one glTF loader. Models are fetched at the URLs the build serves them at (content-hashed names). A model
 * any of whose files failed, the glTF itself or a buffer or image it names, is loaded once more when the deployment
 * now names a file differently; a missing image leaves no error of its own, so each load watches its files.
 */
class DeployedGltfLoader extends GLTFLoader {
  override load(
    url: string,
    onLoad: (gltf: GLTF) => void,
    onProgress?: (event: ProgressEvent) => void,
    onError?: (error: unknown) => void,
  ): void {
    if (url.startsWith("procedural:")) {
      void loadProceduralGltf(url).then(
        (procedural) => {
          if (procedural) onLoad(procedural);
          else if (onError) onError(new Error(`Unknown procedural model: ${url}`));
          else console.error(new Error(`Unknown procedural model: ${url}`));
        },
        (error) => {
          if (onError) onError(error);
          else console.error(error);
        },
      );
      return;
    }
    // The load counts as model preparation until it hands its model over or fails (model-preparation.ts).
    const endPreparation = beginModelPreparation();
    const loaded = (gltf: GLTF) => {
      endPreparation();
      onLoad(gltf);
    };
    const fail = (error: unknown) => {
      endPreparation();
      if (onError) onError(error);
      else console.error(error);
    };
    const attempt = (last: boolean) => {
      const asked = currentModelUrls();
      const { loader, manager, failed } = attemptLoader();
      let abandoned = false;
      const stopListening = whenModelsFallSilent(manager, () => {
        abandoned = true;
        manager.abort();
        if (!last) return void setTimeout(attempt, 0, true);
        fail(new Error(`No answer for the model ${url}`));
      });
      const settle = (gltf: GLTF | null, error?: unknown) => {
        stopListening();
        if (abandoned) return;
        if (gltf && !failed()) return loaded(gltf);
        if (last) return gltf ? loaded(gltf) : fail(error);
        void readDeployedModelUrls().then(() => {
          if (currentModelUrls() !== asked) attempt(true);
          else if (gltf) loaded(gltf);
          else fail(error);
        });
      };
      loader.load(
        url,
        (gltf) => settle(gltf),
        (event) => {
          if (abandoned) return;
          lastModelByteAt = Date.now();
          onProgress?.(event);
        },
        (error) => settle(null, error),
      );
    };
    attempt(false);
  }
}

export const gltfLoader = new DeployedGltfLoader();

export function configureGltfTextureSupport(renderer: RendererSurfaceLike): void {
  ktx2Loader.detectSupport(renderer as unknown as KtxRenderer);
  if (isUnpackedByTheDriver(ktx2Loader.workerConfig))
    ktx2Loader.workerConfig = { ...ktx2Loader.workerConfig, ...WITHOUT_PHONE_FORMATS };
}

const WITHOUT_PHONE_FORMATS = { astcSupported: false, etc1Supported: false, etc2Supported: false };

const isLinuxComputer = (): boolean => /Linux|CrOS/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent);

const isUnpackedByTheDriver = ({ bptcSupported, etc2Supported }: KTX2LoaderWorkerConfig): boolean =>
  isLinuxComputer() && bptcSupported && etc2Supported;

export function loadKtx2Texture(path: string): Promise<Texture> {
  return ktx2Loader.loadAsync(path);
}

export async function loadModelTexture(file: string): Promise<Texture> {
  const path = modelPath(file);
  const asked = currentModelUrls();
  try {
    return await loadKtx2Texture(modelUrl(path));
  } catch (error) {
    await readDeployedModelUrls();
    if (currentModelUrls() === asked) throw error;
    return loadKtx2Texture(modelUrl(path));
  }
}
