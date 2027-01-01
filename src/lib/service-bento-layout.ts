import type { BentoSpan } from "@/types/domain";

export interface ServiceLayoutInput {
  id: string;
  bentoSpan?: BentoSpan;
}

export interface ServiceCardPlacement {
  gridClass: string;
  layoutMode: "stacked" | "horizontal" | "tall";
  effectiveSpan: BentoSpan;
  /** Compact mini-preview CSS placement (always 6-col × 2-row or 4-col × 1-row) */
  previewClass: string;
}

export interface ServiceGridLayout {
  containerClass: string;
  previewContainerClass: string;
  placements: Record<string, ServiceCardPlacement>;
}

/**
 * Computes a tight, closed rectangular desktop grid for service cards so that
 * no matter how the admin sets `standard`, `tall` (vertical), or `wide`
 * (horizontal), all 4 cards always pack neatly inside one compact rectangle
 * with zero empty holes. Mobile/tablet (< lg) stays a uniform 2x2 grid.
 */
export function computeServiceBentoLayout(
  services: ServiceLayoutInput[]
): ServiceGridLayout {
  const placements: Record<string, ServiceCardPlacement> = {};
  const count = services.length;

  if (count !== 4) {
    const containerClass =
      count === 1
        ? "grid grid-cols-1 max-w-xs lg:max-w-[364px] mx-auto gap-1.5 sm:gap-2 lg:gap-3"
        : count === 2
          ? "grid grid-cols-2 max-w-xl lg:max-w-[726px] mx-auto gap-1.5 sm:gap-2 lg:gap-3"
          : count === 3
            ? "grid grid-cols-2 lg:grid-cols-3 gap-1.5 sm:gap-2 lg:gap-3"
            : "grid grid-cols-2 lg:grid-cols-6 lg:grid-flow-dense lg:auto-rows-[minmax(158px,auto)] gap-1.5 sm:gap-2 lg:gap-3";

    services.forEach((svc) => {
      const span: BentoSpan =
        svc.bentoSpan === "wide" || svc.bentoSpan === "tall"
          ? svc.bentoSpan
          : "standard";
      const gridClass =
        count <= 3
          ? "col-span-1"
          : span === "wide"
            ? "lg:col-span-4"
            : span === "tall"
              ? "lg:col-span-2 lg:row-span-2"
              : "lg:col-span-2";
      placements[svc.id] = {
        gridClass,
        layoutMode: span === "wide" ? "horizontal" : span === "tall" ? "tall" : "stacked",
        effectiveSpan: span,
        previewClass:
          span === "wide" ? "col-span-4" : span === "tall" ? "col-span-2 row-span-2" : "col-span-2",
      };
    });

    return {
      containerClass,
      previewContainerClass: "grid grid-cols-6 gap-1.5",
      placements,
    };
  }

  const normalized = services.map((svc, idx) => ({
    id: svc.id,
    idx,
    span: (svc.bentoSpan === "wide" || svc.bentoSpan === "tall"
      ? svc.bentoSpan
      : "standard") as BentoSpan,
  }));

  const tallItems = normalized.filter((x) => x.span === "tall");
  const wideItems = normalized.filter((x) => x.span === "wide");
  const stdItems = normalized.filter((x) => x.span === "standard");

  // Case 1: 2 tall + 2 others (e.g. [tall, standard, standard, tall])
  // Closed 6x2 rectangle: left vertical pillar | 2 middle horizontal cards | right vertical pillar.
  if (tallItems.length === 2) {
    const [leftTall, rightTall] = tallItems;
    const middleTwo = normalized.filter(
      (x) => x.id !== leftTall.id && x.id !== rightTall.id
    );

    placements[leftTall.id] = {
      gridClass: "lg:col-start-1 lg:row-start-1 lg:col-span-2 lg:row-span-2",
      layoutMode: "tall",
      effectiveSpan: "tall",
      previewClass: "col-start-1 row-start-1 col-span-2 row-span-2",
    };
    placements[rightTall.id] = {
      gridClass: "lg:col-start-5 lg:row-start-1 lg:col-span-2 lg:row-span-2",
      layoutMode: "tall",
      effectiveSpan: "tall",
      previewClass: "col-start-5 row-start-1 col-span-2 row-span-2",
    };
    middleTwo.forEach((item, mIdx) => {
      placements[item.id] = {
        gridClass:
          mIdx === 0
            ? "lg:col-start-3 lg:row-start-1 lg:col-span-2 lg:row-span-1"
            : "lg:col-start-3 lg:row-start-2 lg:col-span-2 lg:row-span-1",
        layoutMode: "horizontal",
        effectiveSpan: "wide",
        previewClass:
          mIdx === 0
            ? "col-start-3 row-start-1 col-span-2 row-span-1"
            : "col-start-3 row-start-2 col-span-2 row-span-1",
      };
    });

    return {
      containerClass:
        "grid grid-cols-2 lg:grid-cols-6 lg:auto-rows-[minmax(158px,auto)] gap-1.5 sm:gap-2 lg:gap-3",
      previewContainerClass: "grid grid-cols-6 grid-rows-2 gap-1.5",
      placements,
    };
  }

  // Case 2: 1 tall + 3 others (or 0 tall + 1 wide + 3 standard auto-promoted to 1 tall + 2 std + 1 wide)
  // Closed 6x2 rectangle: 1 vertical pillar (left or right) | 2 compact top cards | 1 horizontal bottom card.
  if (tallItems.length === 1 || (tallItems.length === 0 && wideItems.length === 1)) {
    const pillar = tallItems.length === 1 ? tallItems[0] : stdItems[0];
    const remaining = normalized.filter((x) => x.id !== pillar.id);
    const wideCandidate =
      remaining.find((x) => x.span === "wide") || remaining[remaining.length - 1];
    const topTwo = remaining.filter((x) => x.id !== wideCandidate.id);
    const placeOnRight = tallItems.length === 1 && pillar.idx >= 2;

    if (placeOnRight) {
      placements[pillar.id] = {
        gridClass: "lg:col-start-5 lg:row-start-1 lg:col-span-2 lg:row-span-2",
        layoutMode: "tall",
        effectiveSpan: "tall",
        previewClass: "col-start-5 row-start-1 col-span-2 row-span-2",
      };
      placements[topTwo[0].id] = {
        gridClass: "lg:col-start-1 lg:row-start-1 lg:col-span-2 lg:row-span-1",
        layoutMode: "stacked",
        effectiveSpan: "standard",
        previewClass: "col-start-1 row-start-1 col-span-2 row-span-1",
      };
      placements[topTwo[1].id] = {
        gridClass: "lg:col-start-3 lg:row-start-1 lg:col-span-2 lg:row-span-1",
        layoutMode: "stacked",
        effectiveSpan: "standard",
        previewClass: "col-start-3 row-start-1 col-span-2 row-span-1",
      };
      placements[wideCandidate.id] = {
        gridClass: "lg:col-start-1 lg:row-start-2 lg:col-span-4 lg:row-span-1",
        layoutMode: "horizontal",
        effectiveSpan: "wide",
        previewClass: "col-start-1 row-start-2 col-span-4 row-span-1",
      };
    } else {
      placements[pillar.id] = {
        gridClass: "lg:col-start-1 lg:row-start-1 lg:col-span-2 lg:row-span-2",
        layoutMode: "tall",
        effectiveSpan: "tall",
        previewClass: "col-start-1 row-start-1 col-span-2 row-span-2",
      };
      placements[topTwo[0].id] = {
        gridClass: "lg:col-start-3 lg:row-start-1 lg:col-span-2 lg:row-span-1",
        layoutMode: "stacked",
        effectiveSpan: "standard",
        previewClass: "col-start-3 row-start-1 col-span-2 row-span-1",
      };
      placements[topTwo[1].id] = {
        gridClass: "lg:col-start-5 lg:row-start-1 lg:col-span-2 lg:row-span-1",
        layoutMode: "stacked",
        effectiveSpan: "standard",
        previewClass: "col-start-5 row-start-1 col-span-2 row-span-1",
      };
      placements[wideCandidate.id] = {
        gridClass: "lg:col-start-3 lg:row-start-2 lg:col-span-4 lg:row-span-1",
        layoutMode: "horizontal",
        effectiveSpan: "wide",
        previewClass: "col-start-3 row-start-2 col-span-4 row-span-1",
      };
    }

    return {
      containerClass:
        "grid grid-cols-2 lg:grid-cols-6 lg:auto-rows-[minmax(158px,auto)] gap-1.5 sm:gap-2 lg:gap-3",
      previewContainerClass: "grid grid-cols-6 grid-rows-2 gap-1.5",
      placements,
    };
  }

  // Case 3: 0 tall, 2 wide + 2 standard — checkerboard closed 6x2 rectangle.
  if (tallItems.length === 0 && wideItems.length === 2) {
    placements[wideItems[0].id] = {
      gridClass: "lg:col-start-1 lg:row-start-1 lg:col-span-4 lg:row-span-1",
      layoutMode: "horizontal",
      effectiveSpan: "wide",
      previewClass: "col-start-1 row-start-1 col-span-4 row-span-1",
    };
    placements[stdItems[0].id] = {
      gridClass: "lg:col-start-5 lg:row-start-1 lg:col-span-2 lg:row-span-1",
      layoutMode: "stacked",
      effectiveSpan: "standard",
      previewClass: "col-start-5 row-start-1 col-span-2 row-span-1",
    };
    placements[stdItems[1].id] = {
      gridClass: "lg:col-start-1 lg:row-start-2 lg:col-span-2 lg:row-span-1",
      layoutMode: "stacked",
      effectiveSpan: "standard",
      previewClass: "col-start-1 row-start-2 col-span-2 row-span-1",
    };
    placements[wideItems[1].id] = {
      gridClass: "lg:col-start-3 lg:row-start-2 lg:col-span-4 lg:row-span-1",
      layoutMode: "horizontal",
      effectiveSpan: "wide",
      previewClass: "col-start-3 row-start-2 col-span-4 row-span-1",
    };

    return {
      containerClass:
        "grid grid-cols-2 lg:grid-cols-6 lg:auto-rows-[minmax(158px,auto)] gap-1.5 sm:gap-2 lg:gap-3",
      previewContainerClass: "grid grid-cols-6 grid-rows-2 gap-1.5",
      placements,
    };
  }

  // Case 4: 0 tall, 3 or 4 wide — closed 2x2 horizontal grid.
  if (tallItems.length === 0 && wideItems.length >= 3) {
    normalized.forEach((item) => {
      placements[item.id] = {
        gridClass: "lg:col-span-1",
        layoutMode: "horizontal",
        effectiveSpan: "wide",
        previewClass: "col-span-1 row-span-1",
      };
    });

    return {
      containerClass: "grid grid-cols-2 gap-1.5 sm:gap-2 lg:gap-3",
      previewContainerClass: "grid grid-cols-2 grid-rows-2 gap-1.5",
      placements,
    };
  }

  // Case 5: All 4 standard / 3 tall / 4 tall — flush 1-row 4-column desktop rectangle (2x2 mobile).
  normalized.forEach((item) => {
    placements[item.id] = {
      gridClass: "lg:col-span-1",
      layoutMode: item.span === "tall" ? "tall" : "stacked",
      effectiveSpan: item.span === "tall" ? "tall" : "standard",
      previewClass: "col-span-1 row-span-1",
    };
  });

  return {
    containerClass: "grid grid-cols-2 lg:grid-cols-4 gap-1.5 sm:gap-2 lg:gap-3",
    previewContainerClass: "grid grid-cols-4 gap-1.5",
    placements,
  };
}
