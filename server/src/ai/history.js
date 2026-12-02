// Chooses which earlier chat messages are sent to the AI with a new question.
const MAX_MESSAGES = 12;
const MAX_CHARACTERS = 8000; // keeps requests quick and easy on the daily quota

// "messages" are the completed messages of one conversation, oldest first. The last
// one is the new question. Each has { role: "user" | "assistant", content }.
// Returns the messages to send, in the same order.
export function selectHistory(messages) {
  const chosen = [];
  let size = 0;
  // Newest first, until it gets too long. The new question is always included.
  for (const message of messages.slice(-MAX_MESSAGES).reverse()) {
    size += message.content.length;
    if (chosen.length && size > MAX_CHARACTERS) break;
    chosen.unshift(message);
  }
  // A conversation reads best when it starts with the person, not the AI.
  while (chosen.length > 1 && chosen[0].role !== 'user') chosen.shift();
  return chosen;
}
