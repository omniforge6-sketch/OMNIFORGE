import { parseLegalSections } from "@/lib/legal-defaults";

function renderTextWithEmailLink(text: string) {
  const emailRegex = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g;
  const parts = text.split(emailRegex);
  return parts.map((part, idx) =>
    /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(part) ? (
      <a
        key={`${part}-${idx}`}
        href={`mailto:${part}`}
        className="text-violet-300 hover:underline break-all"
      >
        {part}
      </a>
    ) : (
      part
    )
  );
}

export function LegalDocumentBody({ text }: { text: string }) {
  const sections = parseLegalSections(text);
  return (
    <section className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 sm:p-7 space-y-6 text-sm leading-relaxed text-gray-300">
      {sections.map((section, sIdx) => (
        <div
          key={`${section.heading}-${sIdx}`}
          className={
            sIdx === sections.length - 1 && sections.length > 1
              ? "space-y-2 border-t border-white/[0.06] pt-4"
              : "space-y-2"
          }
        >
          {section.heading && (
            <h2 className="text-base font-semibold text-white">
              {section.heading}
            </h2>
          )}
          {section.blocks.map((block, bIdx) =>
            block.type === "list" ? (
              <ul
                key={`list-${sIdx}-${bIdx}`}
                className="list-disc pl-5 space-y-1.5 text-gray-300"
              >
                {block.items.map((item, iIdx) => (
                  <li key={`item-${sIdx}-${bIdx}-${iIdx}`}>
                    {renderTextWithEmailLink(item)}
                  </li>
                ))}
              </ul>
            ) : (
              <p key={`p-${sIdx}-${bIdx}`}>{renderTextWithEmailLink(block.text)}</p>
            )
          )}
        </div>
      ))}
    </section>
  );
}
