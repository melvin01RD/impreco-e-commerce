"use client";

import { useMemo, type ComponentProps } from "react";
import {
  DndContext as BaseDndContext,
  type Announcements,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { useStorePhrase } from "@/hooks/use-store-phrase";

/** dnd-kit's own context, with its screen-reader text in the reader's language. */
export function DndContext(props: ComponentProps<typeof BaseDndContext>) {
  const tp = useStorePhrase();
  const accessibility = useMemo(() => {
    const announce = (
      english: string,
      item: UniqueIdentifier,
      target?: UniqueIdentifier,
    ) => tp(english, { item, target });
    const announcements: Announcements = {
      onDragStart: ({ active }) =>
        announce("Picked up draggable item {item}.", active.id),
      onDragOver: ({ active, over }) =>
        over
          ? announce(
              "Draggable item {item} was moved over droppable area {target}.",
              active.id,
              over.id,
            )
          : announce(
              "Draggable item {item} is no longer over a droppable area.",
              active.id,
            ),
      onDragEnd: ({ active, over }) =>
        over
          ? announce(
              "Draggable item {item} was dropped over droppable area {target}.",
              active.id,
              over.id,
            )
          : announce("Draggable item {item} was dropped.", active.id),
      onDragCancel: ({ active }) =>
        announce(
          "Dragging was cancelled. Draggable item {item} was dropped.",
          active.id,
        ),
    };
    return {
      announcements,
      screenReaderInstructions: {
        draggable: tp(
          "To pick up a draggable item, press the space bar. While dragging, use the arrow keys to move the item. Press space again to drop the item in its new position, or press escape to cancel.",
        ),
      },
    };
  }, [tp]);

  return <BaseDndContext accessibility={accessibility} {...props} />;
}
