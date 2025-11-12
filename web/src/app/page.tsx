import VideoConverter from "@/components/video-converter";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 py-12 px-4 text-white">
      <div className="flex w-full max-w-5xl flex-col gap-10">
        <header className="flex flex-col items-center gap-4 text-center sm:items-start sm:text-left">
          <span className="rounded-full border border-white/20 px-3 py-1 text-xs uppercase tracking-[0.4em] text-white/70">
            Create
          </span>
          <h1 className="text-4xl font-semibold leading-tight sm:text-5xl">
            Turn your images into cinematic video stories.
          </h1>
          <p className="max-w-2xl text-base text-white/70 sm:text-lg">
            Upload a sequence of images, choose pacing and resolution, and render an
            MP4 video entirely in the browser—no servers, no waiting, just creative freedom.
          </p>
        </header>
        <VideoConverter />
      </div>
    </main>
  );
}
