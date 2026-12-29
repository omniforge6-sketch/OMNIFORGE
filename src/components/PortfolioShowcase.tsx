"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ExternalLink,
  Film,
  FolderKanban,
  Image as ImageIcon,
  Maximize2,
  MessageSquarePlus,
  Play,
  Search,
  Star,
  X,
} from "lucide-react";
import { AutoResizeImage } from "@/components/AutoResizeImage";
import { ModalDialog } from "@/components/ModalDialog";
import { ShowcaseExpandBar } from "@/components/ShowcaseExpandBar";
import { Button } from "@/components/ui/Button";
import SpotlightCard from "@/components/react-bits/SpotlightCard";
import { useAuth } from "@/context/AuthContext";
import { useImageLightbox } from "@/context/ImageLightboxContext";
import { getAutoResizedImageUrl, isImageMediaUrl } from "@/lib/image-resize";
import { useDebouncedValue } from "@/lib/use-debounce";
import type { FeedbackItem, ProjectItem, ServiceItem } from "@/types/domain";

interface PortfolioShowcaseProps {
  projects: ProjectItem[];
  services: ServiceItem[];
  feedback: FeedbackItem[];
  onLeaveFeedback: (projectId: string) => void;
  onRequestSimilar: (serviceId?: string, project?: ProjectItem) => void;
}

export function PortfolioShowcase({
  projects,
  services,
  feedback,
  onLeaveFeedback,
  onRequestSimilar,
}: PortfolioShowcaseProps) {
  const { user } = useAuth();
  const { openGallery } = useImageLightbox();
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedQuery = useDebouncedValue(searchQuery, 200);
  const [activeProject, setActiveProject] = useState<ProjectItem | null>(null);
  const [activeMediaIndex, setActiveMediaIndex] = useState(0);
  const [brokenMediaUrls, setBrokenMediaUrls] = useState<Record<string, boolean>>({});
  const [brokenLogoUrls, setBrokenLogoUrls] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState(false);

  const INITIAL_VISIBLE_COUNT = 4;

  useEffect(() => {
    setExpanded(false);
  }, [selectedCategory, debouncedQuery]);

  const categories = useMemo(() => {
    const set = new Set<string>(["All"]);
    services.forEach((s) => {
      if (s.category) set.add(s.category);
    });
    projects.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [projects, services]);

  const filteredProjects = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return projects.filter((p) => {
      const catMatch =
        selectedCategory === "All" ||
        (p.category || "").toLowerCase() === selectedCategory.toLowerCase();
      if (!catMatch) return false;
      if (!q) return true;
      return (
        (p.title || "").toLowerCase().includes(q) ||
        (p.summary || "").toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q) ||
        (p.clientName || "").toLowerCase().includes(q) ||
        (p.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [projects, selectedCategory, debouncedQuery]);

  function getProjectFeedback(projectId: string) {
    return feedback.filter((f) => f.projectId === projectId);
  }

  const visibleProjects = expanded
    ? filteredProjects
    : filteredProjects.slice(0, INITIAL_VISIBLE_COUNT);

  return (
    <section
      id="portfolio"
      className="scroll-mt-14 sm:scroll-mt-20 py-5 sm:py-9 lg:py-11 border-b border-white/[0.06]"
    >
      <div className="mx-auto max-w-6xl px-2.5 sm:px-5 lg:px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-2 sm:gap-4 mb-4 sm:mb-10">
          <div>
            <span className="text-[10px] sm:text-xs font-semibold uppercase tracking-[0.16em] text-violet-400">
              Our Work
            </span>
            <h2 className="mt-1 sm:mt-2 font-display text-base sm:text-xl lg:text-2xl font-bold text-white text-balance">
              Selected Projects &amp; Client Builds
            </h2>
            <p className="mt-1 sm:mt-2 max-w-2xl text-[11px] sm:text-base text-gray-300">
              Real projects delivered across smart IoT systems, websites, video editing,
              and custom room interiors.
            </p>
          </div>
          {user?.role === "admin" && (
            <Link
              href="/admin?tab=portfolio"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-4 sm:py-2 rounded-lg sm:rounded-xl border border-violet-500/40 bg-violet-500/10 text-[11px] sm:text-xs font-semibold text-violet-200 hover:bg-violet-500/20 transition self-start"
            >
              Add / Edit Projects
              <ArrowUpRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>

        {/* Category Filter Pills + Debounced Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 mb-4 sm:mb-8">
          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar sm:flex-wrap -mx-3 px-3 sm:mx-0 sm:px-0 pb-1">
            {categories.map((category) => {
              const active = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedCategory(category)}
                  className={`shrink-0 min-h-[38px] px-3 py-1.5 sm:px-4 sm:py-2 rounded-full text-[11px] sm:text-xs font-semibold border transition cursor-pointer ${
                    active
                      ? "border-violet-500 bg-violet-600 text-white shadow-[0_0_20px_rgba(124,58,237,0.35)]"
                      : "border-white/10 bg-[#11131A] text-gray-300 hover:text-white hover:border-white/25"
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>
          {projects.length > 0 && (
            <div className="relative w-full sm:w-64 shrink-0">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search projects"
                placeholder="Search projects, tags, clients..."
                className="w-full rounded-xl border border-white/10 bg-[#11131A] pl-8 pr-8 py-2 text-xs text-white placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear project search"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        {filteredProjects.length === 0 ? (
          <div className="rounded-2xl sm:rounded-3xl border border-dashed border-white/15 bg-[#11131A]/70 p-8 sm:p-12 text-center space-y-2.5 sm:space-y-3">
            <FolderKanban className="w-7 h-7 sm:w-9 sm:h-9 text-violet-400 mx-auto" />
            <h3 className="font-display text-base sm:text-xl font-semibold text-white">
              {projects.length === 0
                ? "Featured Projects Coming Soon"
                : debouncedQuery.trim()
                  ? `No Projects Matching "${debouncedQuery.trim()}"`
                  : `No Projects in "${selectedCategory}" Yet`}
            </h3>
            <p className="text-xs sm:text-sm text-gray-400 max-w-md mx-auto">
              {projects.length === 0
                ? "New case studies across smart devices, websites, video production, and interior spaces are added regularly."
                : "Try clearing the search query or selecting a different project category."}
            </p>
            {(selectedCategory !== "All" || searchQuery.trim()) && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory("All");
                    setSearchQuery("");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] px-4 py-2 text-xs font-medium text-white cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3.5">
              {visibleProjects.map((project) => {
              const primaryMedia = project.media?.[0];
              const projectReviews = getProjectFeedback(project.id);
              const avgRating =
                projectReviews.length > 0
                  ? (
                      projectReviews.reduce((s, r) => s + r.rating, 0) /
                      projectReviews.length
                    ).toFixed(1)
                  : null;

              const primaryImage = primaryMedia && isImageMediaUrl(primaryMedia.url, primaryMedia.type);
              const projectLightboxItems = (project.media || [])
                .filter((m) => isImageMediaUrl(m.url, m.type))
                .map((m, idx) => ({
                  url: m.url,
                  title: project.title,
                  caption: m.caption || `Image ${idx + 1} · ${project.category}`,
                }));

              return (
                <article key={project.id} className="group h-full">
                  <SpotlightCard
                    spotlightColor="var(--of-accent)"
                    intensity={0.14}
                    spotlightSize={260}
                    borderGlow={0.55}
                    className="h-full p-0 transition duration-200 flex flex-col justify-between"
                    style={
                      {
                        borderRadius: "var(--of-card-radius)",
                        "--spotlight-card-surface": "var(--of-surface-1)",
                        "--spotlight-card-border": "var(--of-hairline)",
                        "--spotlight-card-shadow": "0 18px 42px -20px rgba(0, 0, 0, 0.7)",
                      } as CSSProperties
                    }
                  >
                    <div className="w-full relative aspect-[4/3] sm:aspect-[16/10] bg-[#06070A] overflow-hidden border-b border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveProject(project);
                          setActiveMediaIndex(0);
                        }}
                        aria-label={`Inspect ${project.title}`}
                        className="w-full h-full flex items-center justify-center p-1.5 sm:p-2 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-inset"
                      >
                        {primaryMedia?.url && !brokenMediaUrls[primaryMedia.url] ? (
                          primaryMedia.type === "video" ? (
                            <div className="relative w-full h-full flex items-center justify-center">
                              <video
                                src={primaryMedia.url}
                                muted
                                loop
                                playsInline
                                preload="metadata"
                                className="w-full h-full object-contain group-hover:scale-[1.03] motion-reduce:group-hover:scale-100 transition duration-500"
                              />
                              <span className="pointer-events-none absolute right-2 top-2 sm:right-3 sm:top-3 inline-flex items-center gap-1 rounded-full bg-black/75 border border-white/15 px-2 py-0.5 sm:px-2.5 sm:py-1 text-[9px] sm:text-[10px] font-semibold text-white">
                                <Play className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-violet-400 fill-violet-400" aria-hidden="true" />
                                Video
                              </span>
                            </div>
                          ) : (
                            <img
                              src={getAutoResizedImageUrl(primaryMedia.url, 900)}
                              alt={project.title}
                              loading="lazy"
                              decoding="async"
                              onError={() =>
                                setBrokenMediaUrls((prev) => ({
                                  ...prev,
                                  [primaryMedia.url]: true,
                                }))
                              }
                              className="w-full h-full object-contain group-hover:scale-[1.03] motion-reduce:group-hover:scale-100 transition duration-500"
                            />
                          )
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center text-gray-400 gap-1.5 bg-gradient-to-br from-[#141722] to-[#0B0C10]">
                            <ImageIcon className="w-6 h-6 sm:w-8 sm:h-8 text-violet-500/50" aria-hidden="true" />
                            <span className="text-[10px] sm:text-[11px] font-mono uppercase tracking-wider text-gray-400">
                              {project.category}
                            </span>
                          </div>
                        )}
                      </button>

                      <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-[#0B0C10]/85 backdrop-blur-md border border-white/10 px-2 py-0.5 text-[9px] sm:text-[10px] font-medium text-violet-300 truncate max-w-[calc(100%-3rem)]">
                        {project.category}
                      </span>

                      {primaryImage && !brokenMediaUrls[primaryMedia.url] && (
                        <button
                          type="button"
                          onClick={() => openGallery(projectLightboxItems, 0)}
                          aria-label={`View ${project.title} image in full size`}
                          title="View Full Size"
                          className="absolute right-2 top-2 z-10 inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/75 hover:bg-violet-600/95 px-1.5 py-0.5 text-[9px] font-medium text-white backdrop-blur-md shadow-lg transition cursor-pointer"
                        >
                          <Maximize2 className="w-2.5 h-2.5" aria-hidden="true" />
                          <span className="hidden sm:inline">Full Size</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveProject(project);
                        setActiveMediaIndex(0);
                      }}
                      className="w-full flex-1 flex flex-col justify-between text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-inset"
                    >
                      <div className="w-full p-2 sm:p-3.5 space-y-1 sm:space-y-1.5">
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {project.clientLogoUrl &&
                              !brokenLogoUrls[project.clientLogoUrl] && (
                                <img
                                  src={project.clientLogoUrl}
                                  alt={project.clientName || "Client logo"}
                                  loading="lazy"
                                  decoding="async"
                                  onError={() =>
                                    setBrokenLogoUrls((prev) => ({
                                      ...prev,
                                      [project.clientLogoUrl]: true,
                                    }))
                                  }
                                  className="w-4 h-4 rounded object-contain bg-white/5 p-0.5 shrink-0"
                                />
                              )}
                            <span className="text-[10px] sm:text-[11px] text-gray-400 truncate">
                              {project.clientName || "Case Study"}
                            </span>
                          </div>

                          {avgRating && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] sm:text-[11px] font-semibold text-amber-300 tabular-nums shrink-0">
                              <Star className="w-2.5 h-2.5 sm:w-3 sm:h-3 fill-amber-400 text-amber-400" aria-hidden="true" />
                              {avgRating}
                            </span>
                          )}
                        </div>

                        <h3 className="font-display text-[11px] sm:text-sm font-bold text-white group-hover:text-violet-200 transition line-clamp-2">
                          {project.title}
                        </h3>

                        <p className="text-[10px] sm:text-xs text-gray-400 line-clamp-2 leading-snug sm:leading-relaxed">
                          {project.summary}
                        </p>
                      </div>

                      <div className="w-full px-2 pb-2 pt-1.5 sm:px-3.5 sm:pb-3 sm:pt-2 flex items-center justify-between gap-1.5 border-t border-white/[0.05]">
                        <div className="hidden sm:flex flex-wrap gap-1.5">
                          {(project.tags || []).slice(0, 3).map((tag, idx) => (
                            <span
                              key={`${tag}-${idx}`}
                              className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/[0.04] text-gray-300"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                        <span className="sm:hidden text-[9px] font-mono text-gray-400 truncate">
                          {(project.tags || [])[0] || project.category}
                        </span>
                        <span className="text-[10px] sm:text-xs font-medium text-violet-300 inline-flex items-center gap-0.5 sm:gap-1 shrink-0">
                          <span className="hidden sm:inline">Inspect</span>
                          <span className="sm:hidden">View</span>
                          <ArrowUpRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                        </span>
                      </div>
                    </button>
                  </SpotlightCard>
                </article>
              );
            })}
            </div>
            {filteredProjects.length > INITIAL_VISIBLE_COUNT && (
              <ShowcaseExpandBar
                expanded={expanded}
                totalCount={filteredProjects.length}
                visibleCount={visibleProjects.length}
                itemLabel="Projects"
                sectionId="portfolio"
                onToggle={() => setExpanded((prev) => !prev)}
              />
            )}
          </>
        )}
      </div>

      {/* Project Spotlight Modal */}
      <ModalDialog
        open={Boolean(activeProject)}
        onClose={() => setActiveProject(null)}
        titleId="portfolio-modal-title"
        closeLabel="Close project detail"
        maxWidthClass="max-w-4xl"
      >
        {activeProject && (
          <div className="space-y-6">
              <div className="pr-10">
                <div className="flex flex-wrap items-center gap-2.5 mb-2">
                  <span className="rounded-full bg-violet-600/20 border border-violet-500/40 px-3 py-1 text-xs font-semibold text-violet-200">
                    {activeProject.category}
                  </span>
                  {activeProject.clientName && (
                    <span className="inline-flex items-center gap-2 text-xs text-gray-300">
                      {activeProject.clientLogoUrl &&
                        !brokenLogoUrls[activeProject.clientLogoUrl] && (
                          <img
                            src={activeProject.clientLogoUrl}
                            alt={activeProject.clientName}
                            decoding="async"
                            onError={() =>
                              setBrokenLogoUrls((prev) => ({
                                ...prev,
                                [activeProject.clientLogoUrl]: true,
                              }))
                            }
                            className="w-5 h-5 rounded object-contain"
                          />
                        )}
                      Client: {activeProject.clientName}
                    </span>
                  )}
                </div>
                <h3
                  id="portfolio-modal-title"
                  className="font-display text-2xl sm:text-3xl font-bold text-white"
                >
                  {activeProject.title}
                </h3>
              </div>

              {/* Media Gallery (Photos + Videos) */}
              {activeProject.media && activeProject.media.length > 0 && (() => {
                const currentMedia = activeProject.media[activeMediaIndex];
                const modalImages = activeProject.media
                  .filter((m) => isImageMediaUrl(m.url, m.type))
                  .map((m, idx) => ({
                    url: m.url,
                    title: activeProject.title,
                    caption: m.caption || `Slide ${idx + 1} · ${activeProject.category}`,
                  }));
                const currentModalImgIdx = Math.max(
                  0,
                  modalImages.findIndex((item) => item.url === currentMedia?.url)
                );

                return (
                  <div className="space-y-3">
                    <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#06070A] min-h-[180px] max-h-[65dvh] flex items-center justify-center">
                      {currentMedia?.type === "video" ? (
                        <video
                          key={currentMedia.url}
                          src={currentMedia.url}
                          controls
                          playsInline
                          className="w-full max-h-[65dvh] aspect-video object-contain"
                        />
                      ) : currentMedia?.url ? (
                        <AutoResizeImage
                          src={currentMedia.url}
                          alt={activeProject.title}
                          caption={currentMedia.caption || activeProject.summary}
                          gallery={modalImages}
                          galleryIndex={currentModalImgIdx}
                          fitMode="fluid"
                          containerClassName="w-full"
                          imgClassName="max-h-[65dvh]"
                          expandLabel="Full Size Display"
                          expandButtonPosition="top-right"
                        />
                      ) : null}
                    </div>

                    {activeProject.media.length > 1 && (
                      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                        {activeProject.media.map((m, idx) => (
                          <button
                            key={`${m.url}-${idx}`}
                            type="button"
                            aria-label={`View slide ${idx + 1}`}
                            aria-pressed={idx === activeMediaIndex}
                            onClick={() => setActiveMediaIndex(idx)}
                            className={`relative w-20 h-14 rounded-xl overflow-hidden border bg-[#06070A] flex items-center justify-center transition shrink-0 cursor-pointer ${
                              idx === activeMediaIndex
                                ? "border-violet-500 ring-2 ring-violet-500/40"
                                : "border-white/10 opacity-70 hover:opacity-100"
                            }`}
                          >
                            {m.type === "video" ? (
                              <div className="w-full h-full bg-[#0B0C10] flex items-center justify-center">
                                <Film className="w-5 h-5 text-violet-300" aria-hidden="true" />
                              </div>
                            ) : (
                              <img
                                src={getAutoResizedImageUrl(m.url, 320)}
                                alt={`Slide ${idx + 1}`}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-contain"
                              />
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 space-y-4">
                  <p className="text-sm sm:text-base text-gray-300 leading-relaxed whitespace-pre-line">
                    {activeProject.description || activeProject.summary}
                  </p>
                  {activeProject.tags?.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {activeProject.tags.map((tag, tagIdx) => (
                        <span
                          key={`${tag}-${tagIdx}`}
                          className="text-xs px-2.5 py-1 rounded-lg border border-white/10 bg-[#0B0C10] text-gray-300"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Linked Client Feedback */}
                <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#0B0C10]/80 p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-white">
                      Linked Client Feedback
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        const id = activeProject.id;
                        setActiveProject(null);
                        onLeaveFeedback(id);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-300 hover:text-violet-200 cursor-pointer"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                      Leave Review
                    </button>
                  </div>

                  {getProjectFeedback(activeProject.id).length === 0 ? (
                    <p className="text-xs text-gray-400">
                      No approved reviews linked to this build yet.
                    </p>
                  ) : (
                    <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
                      {getProjectFeedback(activeProject.id).map((fb) => (
                        <div
                          key={fb.id}
                          className="rounded-xl border border-white/[0.06] bg-[#11131A] p-3 space-y-1.5"
                        >
                          <div
                            role="img"
                            aria-label={`${fb.rating} out of 5 stars`}
                            className="flex items-center gap-1"
                          >
                            {Array.from({ length: fb.rating }).map((_, i) => (
                              <Star
                                key={i}
                                aria-hidden="true"
                                className="w-3.5 h-3.5 text-amber-400 fill-amber-400"
                              />
                            ))}
                          </div>
                          <p className="text-xs text-gray-300 leading-relaxed">
                            &ldquo;{fb.comment}&rdquo;
                          </p>
                          <p className="text-[11px] text-gray-400">
                            {fb.clientName}
                            {fb.clientCompany ? ` · ${fb.clientCompany}` : ""}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-3">
                <div className="flex flex-wrap gap-3">
                  {(() => {
                    const safeLiveUrl = (() => {
                      if (!activeProject.liveUrl) return null;
                      try {
                        const parsed = new URL(activeProject.liveUrl);
                        return parsed.protocol === "http:" ||
                          parsed.protocol === "https:"
                          ? parsed.toString()
                          : null;
                      } catch {
                        return null;
                      }
                    })();
                    if (!safeLiveUrl) return null;
                    return (
                      <a
                        href={safeLiveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-white/15 text-xs font-medium text-gray-200 hover:bg-white/[0.06] transition"
                      >
                        View Live Deployment
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    );
                  })()}
                </div>
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => {
                    const target = activeProject;
                    setActiveProject(null);
                    onRequestSimilar(target.serviceId || undefined, target);
                  }}
                >
                  Send Request to Build
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </Button>
              </div>
          </div>
        )}
      </ModalDialog>
    </section>
  );
}
