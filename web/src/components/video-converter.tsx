/* eslint-disable @next/next/no-img-element */
"use client";

import { ChangeEvent, DragEvent, useEffect, useMemo, useRef, useState } from "react";
import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";

type UploadedImage = {
  id: string;
  file: File;
  previewUrl: string;
  name: string;
  sizeLabel: string;
};

const RESOLUTIONS = [
  { label: "Landscape 1080p (16:9)", value: "1920x1080" },
  { label: "Landscape 720p (16:9)", value: "1280x720" },
  { label: "Square 1080", value: "1080x1080" },
  { label: "Portrait 1080x1920", value: "1080x1920" },
];

const MAX_IMAGES = 40;

const parseResolution = (res: string) => {
  const [width, height] = res.split("x").map((value) => parseInt(value, 10));
  return { width, height };
};

const formatBytes = (bytes: number) => {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, index);
  return `${value.toFixed(value > 10 || index === 0 ? 0 : 1)} ${units[index]}`;
};

const randomId = () => {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

export default function VideoConverter() {
  const [images, setImages] = useState<UploadedImage[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [ffmpeg, setFfmpeg] = useState<FFmpeg | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [status, setStatus] = useState("Waiting for images…");
  const [progress, setProgress] = useState(0);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [fps, setFps] = useState(30);
  const [secondsPerImage, setSecondsPerImage] = useState(2);
  const [resolution, setResolution] = useState(RESOLUTIONS[0].value);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlsRef = useRef<Set<string>>(new Set());
  const videoUrlRef = useRef<string | null>(null);

  const cleanupObjectUrls = () => {
    const previews = Array.from(previewUrlsRef.current);
    previews.forEach((url) => URL.revokeObjectURL(url));
    previewUrlsRef.current.clear();
    const videoHandle = videoUrlRef.current;
    if (videoHandle) {
      URL.revokeObjectURL(videoHandle);
      videoUrlRef.current = null;
    }
  };

  useEffect(() => {
    let active = true;
    const loadFFmpeg = async () => {
      try {
        setStatus("Loading encoder…");
        const ffmpegInstance = new FFmpeg();
        ffmpegInstance.on("log", ({ message }) => {
          if (!message) return;
          setLogs((previous) => {
            const next = [...previous, message];
            return next.slice(-20);
          });
        });
        const baseURL = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd";
        await ffmpegInstance.load({
          coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, "text/javascript"),
          wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, "application/wasm"),
          workerURL: await toBlobURL(`${baseURL}/ffmpeg-core.worker.js`, "text/javascript"),
        });
        if (!active) {
          return;
        }
        setFfmpeg(ffmpegInstance);
        setIsReady(true);
        setStatus("Encoder ready. Add your images to begin.");
      } catch (error) {
        console.error(error);
        setStatus("Failed to load FFmpeg. Please reload the page.");
      }
    };
    loadFFmpeg();
    return () => {
      active = false;
      cleanupObjectUrls();
    };
  }, []);

  const hasSelection = images.length > 0;

  const totalDuration = useMemo(() => {
    if (!hasSelection) return 0;
    return images.length * secondsPerImage;
  }, [images.length, secondsPerImage, hasSelection]);

  const handleFiles = (files: FileList | null) => {
    if (!files?.length) return;

    const maxAdditional = Math.max(0, MAX_IMAGES - images.length);
    const selected = Array.from(files)
      .slice(0, maxAdditional)
      .filter((file) => file.type.startsWith("image/"));

    const next = selected.map<UploadedImage>((file) => ({
      id: `${file.name}-${file.size}-${randomId()}`,
      previewUrl: (() => {
        const url = URL.createObjectURL(file);
        previewUrlsRef.current.add(url);
        return url;
      })(),
      file,
      name: file.name,
      sizeLabel: formatBytes(file.size),
    }));

    setImages((previous) => [...previous, ...next]);
    if (selected.length === 0) {
      setStatus("No new images were added (limit reached or invalid files).");
    } else {
      setStatus(`Loaded ${selected.length} image${selected.length > 1 ? "s" : ""}.`);
    }
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    handleFiles(event.target.files);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleDragOver = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    handleFiles(event.dataTransfer.files);
  };

  const moveImage = (id: string, direction: "up" | "down") => {
    setImages((previous) => {
      const index = previous.findIndex((image) => image.id === id);
      if (index === -1) return previous;
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= previous.length) return previous;
      const copy = [...previous];
      const [item] = copy.splice(index, 1);
      copy.splice(targetIndex, 0, item);
      return copy;
    });
  };

  const removeImage = (id: string) => {
    setImages((previous) => {
      const target = previous.find((image) => image.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrlsRef.current.delete(target.previewUrl);
      }
      return previous.filter((image) => image.id !== id);
    });
  };

  const clearAll = () => {
    cleanupObjectUrls();
    setImages([]);
    setVideoUrl((current) => {
      if (current) {
        URL.revokeObjectURL(current);
      }
      return null;
    });
    setStatus("Cleared selection.");
    setProgress(0);
  };

  const convertToVideo = async () => {
    if (!ffmpeg || !hasSelection) {
      setStatus("Add some images first.");
      return;
    }
    setIsConverting(true);
    setProgress(4);
    setStatus("Preparing frames…");
    setVideoUrl((current) => {
      if (current) {
        URL.revokeObjectURL(current);
      }
      return null;
    });
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
      videoUrlRef.current = null;
    }

    try {
      const fpsValue = Math.max(1, Math.min(60, Math.round(fps)));
      const displaySeconds = Math.max(0.5, Math.min(10, Number(secondsPerImage)));
      const framesPerImage = Math.max(1, Math.round(fpsValue * displaySeconds));
      const totalFrames = framesPerImage * images.length;
      const writtenFiles: string[] = [];

      // Remove artefacts from previous runs
      try {
        const previousFiles = await ffmpeg.listDir("/");
        await Promise.all(
          previousFiles
            .filter((entry) => entry.name.startsWith("frame_"))
            .map((entry) => ffmpeg.deleteFile(entry.name).catch(() => undefined)),
        );
        await ffmpeg.deleteFile("output.mp4").catch(() => undefined);
      } catch {
        // ignore
      }

      let frameIndex = 0;
      for (const image of images) {
        const binary = await fetchFile(image.file);
        for (let i = 0; i < framesPerImage; i += 1) {
          const fileName = `frame_${String(frameIndex).padStart(5, "0")}.png`;
          await ffmpeg.writeFile(fileName, binary);
          writtenFiles.push(fileName);
          frameIndex += 1;
          const writeProgress = Math.min(40, Math.round((frameIndex / totalFrames) * 40));
          setProgress(writeProgress);
        }
      }

      const { width, height } = parseResolution(resolution);
      setStatus("Encoding video…");
      await ffmpeg.exec([
        "-framerate",
        `${fpsValue}`,
        "-i",
        "frame_%05d.png",
        "-vf",
        `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`,
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        "output.mp4",
      ]);
      setProgress(85);
      setStatus("Finalizing video…");

      const fileData = await ffmpeg.readFile("output.mp4");
      const videoBuffer =
        fileData instanceof Uint8Array
          ? new Uint8Array(fileData)
          : new TextEncoder().encode(fileData);
      const videoBlob = new Blob([videoBuffer], { type: "video/mp4" });
      const url = URL.createObjectURL(videoBlob);
      setVideoUrl(url);
      videoUrlRef.current = url;
      setProgress(100);
      setStatus("Video ready! Download or preview below.");

      await Promise.all(
        writtenFiles.map((fileName) => ffmpeg.deleteFile(fileName).catch(() => undefined)),
      );
      await ffmpeg.deleteFile("output.mp4").catch(() => undefined);
    } catch (error) {
      console.error(error);
      setStatus("Something went wrong while encoding. Please try again.");
    } finally {
      setIsConverting(false);
    }
  };

  return (
    <section className="rounded-3xl border border-white/10 bg-white/10 p-6 shadow-2xl shadow-black/40 backdrop-blur">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-black/30 p-6">
          <label
            htmlFor="imageInput"
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-white/20 px-6 py-12 text-center transition ${
              isDragging ? "border-white/60 bg-white/10" : "hover:border-white/40 hover:bg-white/10"
            }`}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              className="h-12 w-12 text-white/70"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 8.25H7.5A2.25 2.25 0 0 0 5.25 10.5V18A2.25 2.25 0 0 0 7.5 20.25h9A2.25 2.25 0 0 0 18.75 18v-7.5A2.25 2.25 0 0 0 16.5 8.25H15M12 15.75V3.75m0 0-3 3m3-3 3 3"
              />
            </svg>
            <div className="flex flex-col gap-1">
              <span className="text-lg font-semibold">Drop your images here</span>
              <span className="text-sm text-white/70">
                PNG, JPG, WebP • Up to {MAX_IMAGES} images • Drag to reorder
              </span>
            </div>
            <button
              type="button"
              className="rounded-full border border-white/30 px-4 py-2 text-sm font-medium text-white/90 transition hover:border-white hover:bg-white/10"
            >
              Browse files
            </button>
            <input
              ref={fileInputRef}
              id="imageInput"
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={handleInputChange}
            />
          </label>
          {hasSelection && (
            <div className="flex flex-col gap-2 text-sm text-white/60">
              <span>
                {images.length} image{images.length > 1 ? "s" : ""} selected · Target video length:{" "}
                {totalDuration.toFixed(1)}s
              </span>
              <span>
                Encoder status: <span className="text-white/90">{status}</span>
              </span>
            </div>
          )}
        </div>

        {hasSelection && (
          <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-black/40 p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-lg font-semibold text-white/90">Timeline</h2>
              <div className="flex flex-wrap gap-3">
                <div className="flex items-center gap-2">
                  <label htmlFor="fps" className="text-sm text-white/60">
                    Frames per second
                  </label>
                  <input
                    id="fps"
                    type="number"
                    min={1}
                    max={60}
                    value={fps}
                    onChange={(event) => setFps(Number(event.target.value))}
                    className="w-20 rounded-lg border border-white/20 bg-white/10 px-3 py-1 text-sm text-white focus:border-white focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <label htmlFor="duration" className="text-sm text-white/60">
                    Seconds per image
                  </label>
                  <input
                    id="duration"
                    type="number"
                    step="0.5"
                    min={0.5}
                    max={10}
                    value={secondsPerImage}
                    onChange={(event) => setSecondsPerImage(Number(event.target.value))}
                    className="w-24 rounded-lg border border-white/20 bg-white/10 px-3 py-1 text-sm text-white focus:border-white focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <label htmlFor="resolution" className="text-sm text-white/60">
                    Resolution
                  </label>
                  <select
                    id="resolution"
                    value={resolution}
                    onChange={(event) => setResolution(event.target.value)}
                    className="rounded-lg border border-white/20 bg-white/10 px-3 py-1 text-sm text-white focus:border-white focus:outline-none"
                  >
                    {RESOLUTIONS.map((option) => (
                      <option key={option.value} value={option.value} className="text-black">
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={clearAll}
                  disabled={isConverting}
                  className="rounded-full border border-red-500/40 px-4 py-2 text-sm font-medium text-red-200 transition hover:border-red-400 hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Clear all
                </button>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {images.map((image, index) => (
                <div
                  key={image.id}
                  className="group relative overflow-hidden rounded-xl border border-white/10 bg-white/5"
                >
                  <img
                    src={image.previewUrl}
                    alt={image.name}
                    className="h-48 w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 transition group-hover:opacity-100" />
                  <div className="absolute bottom-0 left-0 right-0 flex flex-col gap-1 bg-black/60 px-3 py-2 text-xs">
                    <span className="truncate font-medium text-white">{image.name}</span>
                    <span className="text-white/70">#{index + 1} • {image.sizeLabel}</span>
                  </div>
                  <div className="absolute inset-x-0 top-0 flex justify-between p-2 opacity-0 transition group-hover:opacity-100">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => moveImage(image.id, "up")}
                        className="rounded-full bg-white/20 px-2 py-1 text-xs font-medium text-white transition hover:bg-white/40 disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={index === 0 || isConverting}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => moveImage(image.id, "down")}
                        className="rounded-full bg-white/20 px-2 py-1 text-xs font-medium text-white transition hover:bg-white/40 disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={index === images.length - 1 || isConverting}
                      >
                        ↓
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeImage(image.id)}
                      className="rounded-full bg-red-500/60 px-2 py-1 text-xs font-medium text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
                      disabled={isConverting}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-black/40 p-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-1">
              <h2 className="text-lg font-semibold text-white/90">Render</h2>
              <p className="text-sm text-white/60">
                Everything happens locally in your browser thanks to WebAssembly & FFmpeg.
              </p>
            </div>
            <button
              type="button"
              onClick={convertToVideo}
              disabled={!hasSelection || !isReady || isConverting}
              className="flex items-center gap-2 rounded-full bg-white px-5 py-2 text-sm font-semibold text-black transition hover:scale-[1.02] disabled:cursor-not-allowed disabled:opacity-30"
            >
              {isConverting ? (
                <>
                  <span className="h-2 w-2 animate-ping rounded-full bg-black" />
                  Rendering…
                </>
              ) : (
                "Render video"
              )}
            </button>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-400 via-teal-300 to-emerald-400 transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-black/50 p-3 text-xs text-white/70">
            <span className="font-semibold text-white/80">Encoder log</span>
            <div className="max-h-32 overflow-y-auto space-y-1 font-mono">
              {logs.length === 0 ? (
                <span className="text-white/40">Logs will appear here when encoding starts.</span>
              ) : (
                logs.map((log, index) => (
                  <div key={`${log}-${index}`} className="whitespace-pre-wrap">
                    {log}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {videoUrl && (
          <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-black/50 p-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-col gap-1">
                <h2 className="text-lg font-semibold text-white/90">Preview & download</h2>
                <p className="text-sm text-white/60">
                  Share-ready H.264 MP4 with square pixels and wide player compatibility.
                </p>
              </div>
              <div className="flex gap-2">
                <a
                  href={videoUrl}
                  download="image-sequence.mp4"
                  className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-black transition hover:scale-105"
                >
                  Download MP4
                </a>
                <button
                  type="button"
                  onClick={() => {
                    if (!navigator.clipboard || !navigator.clipboard.writeText) {
                      setStatus("Clipboard access is not available in this browser.");
                      return;
                    }
                    navigator.clipboard
                      .writeText(videoUrl)
                      .then(() => setStatus("Copied video URL to clipboard."))
                      .catch(() => setStatus("Unable to copy link. Save the file instead."));
                  }}
                  className="rounded-full border border-white/30 px-4 py-2 text-sm font-semibold text-white transition hover:border-white hover:bg-white/10"
                >
                  Copy link
                </button>
              </div>
            </div>
            <video
              controls
              src={videoUrl}
              className="aspect-video w-full rounded-xl border border-white/10 bg-black object-contain"
            />
          </div>
        )}
      </div>
    </section>
  );
}
