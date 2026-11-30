// The answers someone gave on a sign-up or invitation form (shown to staff only).
import { dueText } from './ui.jsx';

const EDUCATION_LABELS = {
  institution: 'Institution',
  grade: 'Class / Grade',
  board: 'Board',
  year: 'Year',
  stream: 'Stream',
  branch: 'Branch',
  semester: 'Semester',
  role: 'Job role',
  experience: 'Years of experience',
};

export default function ProfileDetails({ profile, interestsLabel = 'Topics of interest' }) {
  if (!profile) return <p className="muted">No sign-up details: this account was added by the Cohort Admin.</p>;
  const { education = {} } = profile;
  const rows = [
    ['Phone', profile.phone],
    ['Gender', profile.gender],
    ['Date of birth', profile.dateOfBirth && dueText(profile.dateOfBirth)],
    ['Pincode', profile.pincode],
    ['City', profile.city],
    ['State', profile.state],
    ['Education status', education.status],
    ...Object.entries(EDUCATION_LABELS).map(([key, label]) => [label, education[key]]),
    ['Company or institution', profile.organisation],
    ['Job role', profile.jobRole],
    [interestsLabel, profile.interests?.join(', ')],
    ['Heard about us from', profile.heardOther || profile.heardFrom],
    ['Consent given', profile.consentAt && new Date(profile.consentAt).toLocaleString('en-IN')],
  ].filter(([, value]) => value);

  return (
    <dl className="details">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
