import { Link } from "react-router";
import LegalPage, { LegalList, LegalSection } from "../components/LegalPage";

// Describes what the app really stores; keep it in step with the backend
// (prisma/schema.prisma, the auth services and the realtime layer).
export default function PrivacyPolicy() {
  return (
    <LegalPage title="Privacy Policy" updated="December 8, 2026">
      <p>
        WePomodoro is a shared Pomodoro study app built as a student project
        (ft_transcendence) at 42 Madrid. This page explains what information the
        app keeps about you, why, for how long, and who else sees it. By using
        WePomodoro you also accept our{" "}
        <Link to="/terms" className="font-semibold text-red-600">
          Terms of Service
        </Link>
        .
      </p>

      <LegalSection title="1. Information we collect">
        <p>
          <strong>Registered accounts.</strong> When you sign up we store:
        </p>
        <LegalList>
          <li>Your email address and username.</li>
          <li>
            Your password, only as a one-way scrypt hash. We never store or see
            the password itself.
          </li>
          <li>
            If you sign in with 42, Google or GitHub: the identifier that
            provider gives your account, plus the email and login it shares with
            us. We do not keep the provider&apos;s access tokens.
          </li>
          <li>
            Your profile picture, if you upload one (PNG, JPEG or WebP, up to
            512 KB).
          </li>
          <li>
            Your statistics: total focus time and minigame wins and losses.
          </li>
          <li>Your friends and friend requests.</li>
          <li>
            Whether two-factor authentication is on, and when your email was
            verified.
          </li>
        </LegalList>
        <p>
          <strong>Guests.</strong> If you continue as a guest we only store the
          display name you choose. Guests have no stats, friends or profile.
        </p>
        <p>
          <strong>Sign-in and security data.</strong> Each sign-in creates a
          session identified by a random token; we store only a hash of it.
          Six-digit codes for email verification, password reset and two-factor
          sign-in are also stored only as hashes.
        </p>
        <p>
          <strong>Study rooms.</strong> Rooms, their timers, chat messages and
          minigame matches live only in the server&apos;s memory. They are never
          written to the database. A room keeps its latest 100 chat messages,
          which everyone in the room can read.
        </p>
        <p>
          <strong>Technical data.</strong> The server keeps your IP address in
          memory for a few minutes to limit repeated sign-in attempts and other
          abuse.
        </p>
      </LegalSection>

      <LegalSection title="2. How we use it">
        <LegalList>
          <li>To create your account and sign you in.</li>
          <li>
            To email you verification, password-reset and two-factor codes. We
            send no newsletters or marketing.
          </li>
          <li>
            To run study rooms, chat and minigames, and to record your focus
            time and game results.
          </li>
          <li>
            To show your friends whether you are online and, if you are in a
            room, its code so they can join you.
          </li>
          <li>To protect the service from abuse.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="3. Who can see your information">
        <LegalList>
          <li>
            <strong>Everyone in your room</strong> sees your name, your chat
            messages and your minigame status.
          </li>
          <li>
            <strong>Your friends</strong> see your username, whether you are
            online and the code of the room you are in.
          </li>
          <li>
            <strong>Your profile picture is public</strong>: anyone with its
            address can view it.
          </li>
          <li>
            <strong>Administrators</strong> can see registered users (username,
            email, role) and active guests, and can delete them.
          </li>
        </LegalList>
        <p>We do not sell your information or show ads.</p>
      </LegalSection>

      <LegalSection title="4. Third-party services">
        <LegalList>
          <li>
            <strong>Email provider</strong>: the emails with your codes are sent
            through an SMTP service, which receives your email address and the
            message.
          </li>
          <li>
            <strong>42, Google and GitHub</strong>: only if you choose to sign
            in with them. Their own privacy policies apply to what they do.
          </li>
          <li>
            <strong>42 API</strong>: usernames that match real 42 logins are
            reserved for their owners. When you sign up, change your username or
            pick a guest name made only of letters, digits, &quot;_&quot; or
            &quot;-&quot;, that name is looked up in the 42 API.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="5. Data stored in your browser">
        <LegalList>
          <li>
            <strong>Local storage</strong>: your session token and basic account
            details, so you stay signed in (<code>transcendence-auth</code>),
            and your light/dark theme choice (<code>wepomodoro-theme</code>).
          </li>
          <li>
            <strong>Session storage</strong>: a guest&apos;s session token. It
            is forgotten when you close the tab.
          </li>
          <li>
            <strong>Cookie</strong>: a short-lived <code>oauth_state</code>{" "}
            cookie (10 minutes) while you sign in with 42, Google or GitHub, to
            protect that sign-in.
          </li>
        </LegalList>
        <p>We use no advertising, analytics or tracking cookies.</p>
      </LegalSection>

      <LegalSection title="6. How long we keep it">
        <LegalList>
          <li>
            Account data, stats and friends: until you delete your account.
          </li>
          <li>Sessions: 7 days, or until you log out.</li>
          <li>
            Email codes: between 5 and 15 minutes. An unfinished sign-up is
            deleted after 10 minutes.
          </li>
          <li>
            Guests: deleted about 15 seconds after their last connection closes,
            and in any case within one day.
          </li>
          <li>
            Rooms, chat and matches: until the room is empty or the server
            restarts.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="7. Your choices">
        <LegalList>
          <li>
            View and change your username, email, password and profile picture
            on your Profile page.
          </li>
          <li>Turn two-factor authentication on or off.</li>
          <li>
            Delete your account at any time from your Profile page. This
            permanently deletes your account, profile picture, stats, friends
            and sessions.
          </li>
          <li>
            For a copy of your data or any other request, contact the team
            through the project repository (see below).
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="8. Security">
        <p>
          Passwords, session tokens and codes are stored only as hashes, codes
          expire quickly and allow a limited number of attempts, and changing or
          resetting your password signs out your other sessions. No system is
          perfectly secure, so please use a password you do not use anywhere
          else.
        </p>
      </LegalSection>

      <LegalSection title="9. Changes and contact">
        <p>
          We may update this policy as the app changes; the date at the top
          shows the latest version. WePomodoro is developed by marcolop,
          igngonza, fdurban-, mamaratr and rcarpio- at 42 Madrid. You can reach
          the team through the project&apos;s repository at{" "}
          <a
            href="https://github.com/marcosls13/WePomodoro"
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-red-600"
          >
            github.com/marcosls13/WePomodoro
          </a>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
