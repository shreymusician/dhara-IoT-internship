// The personal details part of "My account", filled in with what is already saved.
import { useState } from 'react';
import PlaceFields from './PlaceFields.jsx';
import { Input, Optional, PhoneInput, Select } from './fields.jsx';

export default function PersonalDetails({ role, profile, options }) {
  const saved = profile ?? {};
  const study = saved.education ?? {};
  const [status, setStatus] = useState(study.status ?? '');
  const isIntern = role === 'intern';
  const today = new Date().toLocaleDateString('en-CA');

  return (
    <>
      <PhoneInput name="phone" defaultValue={saved.phone} required />
      <div className="row">
        <Select label="Gender" name="gender" options={options.genders} defaultValue={saved.gender} required />
        <Input label="Date of birth" type="date" name="dateOfBirth" defaultValue={saved.dateOfBirth} max={today} />
      </div>
      <h2 className="form-section">Where you live</h2>
      <PlaceFields initial={saved} />

      <h2 className="form-section">{isIntern ? 'Education and interests' : 'Work and expertise'}</h2>
      {isIntern ? (
        <>
          <Select
            label="Current education status"
            name="status"
            options={Object.keys(options.education)}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            required
          />
          {options.education[status]?.length > 0 && (
            <div className="follow-up" key={status}>
              {options.education[status].map((field) => {
                // Show saved answers only for the status they belong to.
                const value = status === study.status ? study[field.name] : undefined;
                return field.options ? (
                  <Select
                    key={field.name}
                    label={field.label}
                    name={`edu-${field.name}`}
                    options={field.options}
                    required={field.required}
                    defaultValue={value}
                  />
                ) : (
                  <Input
                    key={field.name}
                    label={field.label}
                    name={`edu-${field.name}`}
                    optional={!field.required}
                    defaultValue={value}
                    maxLength={120}
                  />
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="row">
          <Input label="Company or institution" name="organisation" optional defaultValue={saved.organisation} maxLength={120} />
          <Input label="Job role" name="jobRole" optional defaultValue={saved.jobRole} maxLength={120} />
        </div>
      )}

      <fieldset>
        <legend>
          {isIntern ? 'Topics of interest' : 'Areas of expertise'} <Optional />
        </legend>
        {options.topics.map((topic) => (
          <label className="check" key={topic}>
            <input type="checkbox" name="interests" value={topic} defaultChecked={saved.interests?.includes(topic)} />
            {topic}
          </label>
        ))}
      </fieldset>
    </>
  );
}

// Collects what is in these boxes, ready to send to the server.
export function readPersonalDetails(form, role, options) {
  const data = new FormData(form);
  const get = (name) => data.get(name) ?? '';
  const details = Object.fromEntries(
    ['phone', 'gender', 'dateOfBirth', 'pincode', 'city', 'state'].map((name) => [name, get(name)]),
  );
  details.interests = data.getAll('interests');
  if (role !== 'intern') {
    return { ...details, organisation: get('organisation'), jobRole: get('jobRole') };
  }
  const status = get('status');
  const answers = (options.education[status] ?? []).map((field) => [field.name, get(`edu-${field.name}`)]);
  return { ...details, education: { status, ...Object.fromEntries(answers) } };
}
