import { Link } from "react-router";
import LegalPage, { LegalList, LegalSection } from "../components/LegalPage";

export default function TermsOfService() {
  return (
    <LegalPage title="Terms of Service" updated="December 8, 2026">
      <p>
        These terms apply to everyone who uses WePomodoro, with an account or as
        a guest. By using the app you agree to them and to our{" "}
        <Link to="/privacy" className="font-semibold text-red-600">
          Privacy Policy
        </Link>
        . If you do not agree, please do not use WePomodoro.
      </p>

      <LegalSection title="1. The service">
        <p>
          WePomodoro lets you study in shared rooms with a common Pomodoro
          timer, chat with the people in your room and play short minigames
          during breaks. Registered users also get a profile, friends and
          statistics. WePomodoro is a free, non-commercial student project
          (ft_transcendence) developed at 42 Madrid.
        </p>
      </LegalSection>

      <LegalSection title="2. Accounts and guests">
        <LegalList>
          <li>
            Give a real email address you control: it is used to verify your
            account and to send you security codes.
          </li>
          <li>
            You are responsible for keeping your password safe and for what
            happens in your account. We recommend turning on two-factor
            authentication.
          </li>
          <li>
            Usernames that are real 42 logins are reserved for their owners, who
            can sign in with 42. Guests cannot use the name of a registered user
            or of another active guest.
          </li>
          <li>
            Do not impersonate other people, including other students, staff or
            the WePomodoro team.
          </li>
          <li>
            Guest sessions are temporary: a guest is deleted shortly after
            leaving and keeps no stats or friends.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="3. Acceptable use">
        <p>When using WePomodoro, you agree not to:</p>
        <LegalList>
          <li>
            Harass, threaten or insult other people, or post hateful, sexual,
            violent or illegal content in chat, usernames or profile pictures.
          </li>
          <li>Spam the chat or send unwanted game invitations repeatedly.</li>
          <li>
            Try to break, overload or get around the security of the service:
            for example by guessing passwords or codes, using bots or scripts,
            or getting around rate limits.
          </li>
          <li>
            Access accounts, rooms or data that are not yours, or cheat in
            minigames by manipulating the app or its connection.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="4. Rooms, chat and minigames">
        <LegalList>
          <li>
            Only the creator of a room can start its timer. If the creator
            leaves before starting, the room closes.
          </li>
          <li>
            Chat messages are visible to everyone in the room and are not saved:
            they disappear when the room closes.
          </li>
          <li>
            For registered users, every finished minigame with a winner adds a
            win or a loss to their stats. Draws and guests are not recorded.
          </li>
          <li>
            Rooms, chat and matches only exist while the server is running. A
            restart or an update can end them without notice.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="5. Your content">
        <p>
          You keep the rights to what you post (chat messages, usernames and
          profile pictures) and are responsible for it. You give us permission
          to store and show it to other users as needed to run the service. Your
          profile picture is public.
        </p>
      </LegalSection>

      <LegalSection title="6. Moderation and account deletion">
        <LegalList>
          <li>
            Administrators may delete any account or guest session that breaks
            these terms, at any time and without notice. The person is removed
            from their room immediately.
          </li>
          <li>
            You can delete your own account at any time from your Profile page.
            Deletion is permanent and cannot be undone.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="7. No warranty">
        <p>
          WePomodoro is provided &quot;as is&quot; and &quot;as available&quot;,
          without warranties of any kind. As a student project it may contain
          bugs, change, or stop being available at any time. To the extent the
          law allows, the WePomodoro team is not liable for any loss of data,
          study time or statistics, or for any other damage from using the app.
        </p>
      </LegalSection>

      <LegalSection title="8. Changes and contact">
        <p>
          We may update these terms; the date at the top shows the latest
          version, and continuing to use WePomodoro means you accept it. For
          questions, contact the team through the project&apos;s repository at{" "}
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
