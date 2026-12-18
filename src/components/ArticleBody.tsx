import { withImageBase } from "@/lib/content";
import { ProseLightbox } from "./ProseLightbox";
import { ProseVideo } from "./ProseVideo";

/** Renders HTML migrated from the old site (our own content, cleaned at import); linked photos open in a viewer. */
export function ArticleBody({ html }: { html: string }) {
  return (
    <>
      <div className="prose" dangerouslySetInnerHTML={{ __html: withImageBase(html) }} />
      <ProseLightbox />
      <ProseVideo />
    </>
  );
}
