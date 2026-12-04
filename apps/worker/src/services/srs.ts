import { createEmptyCard, fsrs, type Card, type Grade, State } from "ts-fsrs";

// FSRS dùng tham số mặc định; bật fuzz để các thẻ học cùng ngày không dồn hạn về một ngày.
const scheduler = fsrs({ enable_fuzz: true });

/** Dạng lưu trong srs_cards.fsrs_state_json (ngày lưu ISO). */
type StoredCard = Omit<Card, "due" | "last_review"> & { due: string; last_review?: string };

export function newCard(now: Date): Card {
  return createEmptyCard(now);
}

export function serializeCard(card: Card): string {
  const stored: StoredCard = {
    ...card,
    due: card.due.toISOString(),
    last_review: card.last_review ? card.last_review.toISOString() : undefined,
  };
  return JSON.stringify(stored);
}

export function parseCard(json: string): Card {
  const s = JSON.parse(json) as StoredCard;
  return {
    ...s,
    due: new Date(s.due),
    last_review: s.last_review ? new Date(s.last_review) : undefined,
  };
}

/** Áp một lượt trả lời lên thẻ. rating: 1 Again, 2 Hard, 3 Good, 4 Easy. */
export function review(card: Card, rating: 1 | 2 | 3 | 4, now: Date): Card {
  return scheduler.next(card, now, rating as Grade).card;
}

/** Trạng thái tổng của từ suy ra từ thẻ (dùng cho user_items). */
export function itemStatusFromCard(card: Card): "learning" | "known" | "mastered" {
  if (card.state === State.Review && card.stability >= 60) return "mastered";
  if (card.state === State.Review) return "known";
  return "learning";
}
