import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, ChevronRight, School, SlidersHorizontal, UserRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/common/Toast';
import * as authApi from '../../services/authApi';
import * as adminApi from '../../services/adminApi';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import './settings.css';

/** On/off switch that saves at once. */
function SettingSwitch({ label, description, checked, onChange, disabled }) {
  const id = useId();
  return (
    <div className="evsu-setting">
      <div className="evsu-setting__text">
        <label htmlFor={id} className="evsu-setting__label">{label}</label>
        <div id={`${id}-desc`} className="evsu-setting__desc">{description}</div>
      </div>
      <div className="form-check form-switch evsu-setting__switch">
        <input id={id} type="checkbox" role="switch" className="form-check-input" checked={checked} disabled={disabled}
          aria-describedby={`${id}-desc`} onChange={(e) => onChange(e.target.checked)} />
      </div>
    </div>
  );
}

/** A section of Settings; opens on its own page. */
function LinkRow({ to, icon: Icon, title, description }) {
  return (
    <Link to={to} className="evsu-setting evsu-setting--link">
      <span className="evsu-setting__icon" aria-hidden="true"><Icon size={18} /></span>
      <span className="evsu-setting__text">
        <span className="evsu-setting__label">{title}</span>
        <span className="evsu-setting__desc">{description}</span>
      </span>
      <ChevronRight size={18} aria-hidden="true" className="text-muted-evsu" />
    </Link>
  );
}

/**
 * The other settings pages, per role. The administrator's sidebar already links to Instructor
 * accounts and Grading criteria, so they are not repeated here.
 */
function sectionsFor(role) {
  const profile = { to: '/settings/profile', icon: UserRound, title: 'My profile', description: 'Your name, email, username, password, and profile photo.' };
  return role === 'ADMIN'
    ? [profile]
    : [{ to: '/settings/grading', icon: SlidersHorizontal, title: 'Grading criteria', description: 'The weights your classes are graded with, and their version history.' }, profile];
}

export default function SettingsPage() {
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const workingClass = user?.preferences?.workingClass ?? true;

  const chatHistory = user?.preferences?.chatHistory ?? true;

  /** Saves one on/off setting at once; the switch moves immediately and goes back if saving fails. */
  const setPreference = async (name, on, saved) => {
    setSaving(true);
    const previous = user;
    updateUser({ ...user, preferences: { ...user.preferences, [name]: on } });
    try {
      updateUser(await authApi.updatePreferences({ [name]: on }));
      toast.success(saved);
      return true;
    } catch (error) {
      updateUser(previous);
      toast.error(error.message);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const setWorkingClass = (on) => setPreference('workingClass', on, on ? 'Working class turned on.' : 'Working class turned off. Each page now has its own class selector.');

  const setChatHistory = async (on) => {
    const done = await setPreference('chatHistory', on, on ? 'Chat history turned on.' : 'Chat history turned off. Your saved chats are kept.');
    if (done) queryClient.removeQueries({ queryKey: ['assistant-chats'] }); // read the list again the next time the Chat page shows it
  };

  const isAdmin = user?.role === 'ADMIN';

  // The administrator's system settings (instructors never ask for them).
  const SYSTEM_KEY = ['admin', 'settings'];
  const system = useQuery({ queryKey: SYSTEM_KEY, queryFn: adminApi.getSettings, enabled: isAdmin });
  const instructorCriteria = system.data?.instructorCriteria ?? false;
  const setInstructorCriteria = async (on) => {
    setSaving(true);
    queryClient.setQueryData(SYSTEM_KEY, { ...system.data, instructorCriteria: on });
    try {
      const result = await adminApi.updateSettings({ instructorCriteria: on });
      queryClient.setQueryData(SYSTEM_KEY, { instructorCriteria: result.instructorCriteria });
      queryClient.invalidateQueries({ queryKey: ['grading'] });
      const using = result.instructorsUsingOwn;
      toast.success(on
        ? 'Instructors can now use their own grading criteria.'
        : `Every class now uses the shared grading criteria.${using ? ` ${using} instructor${using === 1 ? '' : 's'} had their own weights in use; those are kept.` : ''}`);
    } catch (error) {
      queryClient.setQueryData(SYSTEM_KEY, { ...system.data, instructorCriteria: !on });
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="evsu-settings">
      {!isAdmin && (
      <section className="evsu-card p-4 p-md-5" aria-labelledby="settings-classes">
        <div className="evsu-settings__head">
          <span className="evsu-setting__icon" aria-hidden="true"><School size={18} /></span>
          <div>
            <h2 id="settings-classes" className="h5 mb-1">Classes</h2>
            <p className="small text-muted-evsu mb-0">How the class pages choose which class to show.</p>
          </div>
        </div>
        <SettingSwitch
          label="Use a working class"
          checked={workingClass}
          disabled={saving}
          onChange={setWorkingClass}
          description={workingClass ? (
            <>On: you pick one class with <strong>Work in this class</strong> on the Classes page (or the dashboard filter), and Students, Attendance, Written Quizzes, Performance Activities, Examinations, and Grading all show that class.</>
          ) : (
            <>Off: each of those pages has its own <strong>Class</strong> selector and remembers its own choice, so for example Attendance and Grading can show different classes.</>
          )}
        />
      </section>
      )}

      {isAdmin && (
      <section className="evsu-card p-4 p-md-5" aria-labelledby="settings-grading">
        <div className="evsu-settings__head">
          <span className="evsu-setting__icon" aria-hidden="true"><SlidersHorizontal size={18} /></span>
          <div>
            <h2 id="settings-grading" className="h5 mb-1">Grading</h2>
            <p className="small text-muted-evsu mb-0">Who decides the weights classes are graded with.</p>
          </div>
        </div>
        {system.error ? (
          <p className="small text-danger mb-0" role="alert">This setting could not be loaded. <button type="button" className="btn btn-link btn-sm p-0 align-baseline" onClick={() => system.refetch()}>Try again</button></p>
        ) : (
        <SettingSwitch
          label="Let instructors use their own grading criteria"
          checked={instructorCriteria}
          disabled={saving || system.isPending}
          onChange={setInstructorCriteria}
          description={instructorCriteria ? (
            <>On: each instructor can set their own weights in <strong>Grading criteria</strong> and grade their classes with them. Instructors who do not are graded with the shared criteria. Only the weights can differ; the grade conversion and the INC rule stay the same for everyone.</>
          ) : (
            <>Off: every class is graded with the shared criteria you set in <strong>Grading criteria</strong>. Weights that instructors saved earlier are kept and apply again if you turn this back on.</>
          )}
        />
        )}
      </section>
      )}

      <section className="evsu-card p-4 p-md-5" aria-labelledby="settings-assistant">
        <div className="evsu-settings__head">
          <span className="evsu-setting__icon" aria-hidden="true"><Bot size={18} /></span>
          <div>
            <h2 id="settings-assistant" className="h5 mb-1">Assistant</h2>
            <p className="small text-muted-evsu mb-0">What the Chat page remembers.</p>
          </div>
        </div>
        <SettingSwitch
          label="Keep chat history"
          checked={chatHistory}
          disabled={saving}
          onChange={setChatHistory}
          description={chatHistory ? (
            <>On: your chats with the assistant are saved to your account, so the history is there on any device or browser you sign in on. You can delete a chat from the Chat page.</>
          ) : (
            <>Off: new conversations are not saved, and one is gone as soon as you leave the Chat page. The chats you already saved are kept and come back when you turn this on again. To remove one, delete it from the Chat page.</>
          )}
        />
      </section>

      <section className="evsu-card p-4 p-md-5" aria-labelledby="settings-more">
        <h2 id="settings-more" className="h5 mb-3">{isAdmin ? 'Account' : 'More settings'}</h2>
        <div className="evsu-settings__links">
          {sectionsFor(user?.role).map((section) => <LinkRow key={section.to} {...section} />)}
        </div>
      </section>
    </div>
  );
}
