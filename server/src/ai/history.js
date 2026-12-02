// Chooses which earlier chat messages are sent to the AI with a new question.

// "messages" are the completed messages of one conversation, oldest first. The last
// one is the new question. Each has { role: "user" | "assistant", content }.
// Returns the messages to send, in the same order.
export function selectHistory(messages) {
  // TODO(human): decide how much of the conversation the AI should remember.
  // Until then only the new question is sent, so the AI has no memory of earlier turns.
  return messages.slice(-1);
}
