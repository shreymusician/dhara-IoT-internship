// Removes an intern for good, with everything the app holds about them.
// Deactivating (routes/interns.js) is the temporary choice; this cannot be undone.
import { AgendaEvent } from '../models/AgendaEvent.js';
import { Certificate } from '../models/Certificate.js';
import { CertificateFile } from '../models/CertificateFile.js';
import { AIConversation } from '../models/AIConversation.js';
import { AIMessage } from '../models/AIMessage.js';
import { AIProviderCredential } from '../models/AIProviderCredential.js';
import { AIUserPreference } from '../models/AIUserPreference.js';
import { Assignment } from '../models/Assignment.js';
import { LoginRecord } from '../models/LoginRecord.js';
import { QuizAttempt } from '../models/QuizAttempt.js';
import { Session } from '../models/Session.js';
import { Submission } from '../models/Submission.js';
import { SubmissionFile } from '../models/SubmissionFile.js';
import { User } from '../models/User.js';

export async function removeIntern(intern) {
  const id = intern._id;
  // First lock them out, so nothing new is saved while the rest is removed.
  await User.updateOne({ _id: id }, { active: false, $inc: { tokenVersion: 1 } });

  const conversations = await AIConversation.find({ owner: id }).distinct('_id');
  const certificates = await Certificate.find({ intern: id }).distinct('_id');
  await Promise.all([
    Submission.deleteMany({ intern: id }),
    SubmissionFile.deleteMany({ intern: id }),
    Assignment.updateMany({ assignedTo: id }, { $pull: { assignedTo: id } }),
    Session.updateMany({ 'records.intern': id }, { $pull: { records: { intern: id } } }),
    QuizAttempt.deleteMany({ user: id }),
    LoginRecord.deleteMany({ user: id }),
    AIMessage.deleteMany({ conversation: { $in: conversations } }),
    AIProviderCredential.deleteMany({ user: id }),
    AIUserPreference.deleteMany({ user: id }),
    AgendaEvent.deleteMany({ owner: id }),
    CertificateFile.deleteMany({ certificate: { $in: certificates } }),
    Certificate.deleteMany({ intern: id }),
  ]);
  await AIConversation.deleteMany({ owner: id });

  // The account goes last: if something above fails, the delete can be tried again.
  await User.deleteOne({ _id: id });
}
