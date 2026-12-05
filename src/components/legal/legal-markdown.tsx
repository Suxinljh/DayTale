import { Fragment } from "react";

import { parseLegalMarkdown } from "@/components/legal/legal-document";

/** Bold is the only inline mark the documents use. */
export function LegalInline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
        part.startsWith("**") && part.endsWith("**") ? (
          <strong key={index} className="font-medium text-neutral-200">
            {part.slice(2, -2)}
          </strong>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </>
  );
}

export function LegalMarkdown({ source }: { source: string }) {
  const blocks = parseLegalMarkdown(source);

  return (
    <div className="mt-8">
      {blocks.map((block, index) => {
        switch (block.kind) {
          case "heading":
            return block.level === 2 ? (
              <h2
                key={index}
                className="mt-11 scroll-mt-24 text-[15px] leading-snug font-medium text-neutral-0"
              >
                <LegalInline text={block.text} />
              </h2>
            ) : (
              <h3 key={index} className="mt-7 text-[13px] font-medium text-neutral-100">
                <LegalInline text={block.text} />
              </h3>
            );

          case "paragraph":
            return (
              <p key={index} className="mt-3 text-[13px] leading-[1.95] text-neutral-450">
                <LegalInline text={block.text} />
              </p>
            );

          case "list":
            return block.ordered ? (
              <ol
                key={index}
                className="mt-3 list-decimal space-y-2 pl-5 text-[13px] leading-[1.9] text-neutral-450 marker:text-neutral-600"
              >
                {block.items.map((item, itemIndex) => (
                  <li key={itemIndex}>
                    <LegalInline text={item} />
                  </li>
                ))}
              </ol>
            ) : (
              <ul
                key={index}
                className="mt-3 list-disc space-y-2 pl-5 text-[13px] leading-[1.9] text-neutral-450 marker:text-neutral-600"
              >
                {block.items.map((item, itemIndex) => (
                  <li key={itemIndex}>
                    <LegalInline text={item} />
                  </li>
                ))}
              </ul>
            );

          case "table":
            return (
              <div key={index} className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-[12px] leading-relaxed">
                  <thead>
                    <tr>
                      {block.head.map((cell, cellIndex) => (
                        <th
                          key={cellIndex}
                          className="border-b border-line px-3 py-2 font-medium text-neutral-200"
                        >
                          <LegalInline text={cell} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        {row.map((cell, cellIndex) => (
                          <td
                            key={cellIndex}
                            className="border-b border-line/70 px-3 py-2.5 align-top text-neutral-450"
                          >
                            <LegalInline text={cell} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case "rule":
            return <hr key={index} className="mt-8 border-line" />;
        }
      })}
    </div>
  );
}
