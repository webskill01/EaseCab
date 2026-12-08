import { COMPANY } from '@/config/company'

export const metadata = {
  title: 'Privacy Policy — EaseCab',
}

export default function PrivacyPolicy() {
  return (
    <article className="prose prose-gray max-w-none">
      <h1>Privacy Policy</h1>
      <p className="text-sm text-gray-500">
        Effective Date: May 30, 2026 &nbsp;·&nbsp; Last Updated: December 8, 2026
      </p>

      <h2>1. Introduction</h2>
      <p>
        EaseCab (&quot;we&quot;, &quot;us&quot;, &quot;our&quot;) operates the EaseCab platform
        available at easecab.com — a taxi ride leads service for drivers and vendors in India. This
        Privacy Policy explains what information we collect, why we collect it, how we use it, and
        the choices you have.
      </p>
      <p>
        By using EaseCab, you agree to the collection and use of information as described in this
        policy. If you do not agree, please do not use the platform.
      </p>

      <h2>2. Information We Collect</h2>
      <h3>2.1 Account Information</h3>
      <p>
        We collect your Indian mobile phone number when you register. Your number is used solely for
        authentication via one-time password (OTP) through Firebase Authentication. We do not store
        OTPs.
      </p>

      <h3>2.2 Profile Information</h3>
      <p>
        You may optionally provide your name, preferred vehicle type, and service area (city). This
        information is used to personalise your experience.
      </p>

      <h3>2.3 Location Information</h3>
      <p>
        Location permission is optional — you may decline without losing access to the ride feed.
        We use it in two places:
      </p>
      <ul>
        <li>
          <strong>City suggestion:</strong> approximate location, used once to suggest your city for
          targeted push notifications about new ride leads.
        </li>
        <li>
          <strong>Fuel &amp; CNG finder:</strong> your approximate location, sent to our server only
          while you search, to find pumps near you or along your route. We do not save these
          searches or track your movement.
        </li>
        <li>
          <strong>Adding a missing pump:</strong> if you choose to add a pump, the spot you pin on
          the map is saved as that pump&apos;s location, linked to your account so our team can
          review it. If you delete your account, this link is removed.
        </li>
      </ul>

      <h3>2.4 Payment Information</h3>
      <p>
        Subscription payments are processed by Cashfree Payments. We share your registered phone
        number with Cashfree to create the payment order. We do not receive, store, or have access
        to your card number, bank account details, or UPI credentials. We store only subscription
        status, plan period, and Cashfree order and payment identifiers.
      </p>

      <h3>2.4A Border Tax Filings</h3>
      <p>
        If you file border tax through EaseCab, we store the vehicle number and trip details you
        enter, the status of the filing, the tax amount the portal quotes, and the government
        receipt number. The receipt file itself is deleted 24 hours after the tax validity ends.
        We send these details to the government Parivahan checkpost portal only to file
        the tax you asked for. You pay the government directly through your own UPI app. We never
        see your UPI or bank details.
      </p>

      <h3>2.5 Usage Data</h3>
      <p>
        We collect standard server logs including IP address, device type, operating system,
        browser/app version, pages visited, ride cards viewed, and actions taken. Logs are used
        for security, debugging, and aggregated analytics. Logs never contain phone numbers, OTPs,
        JWT tokens, or payment credentials.
      </p>
      <p>
        In the app we also record which screens you open and key actions (for example signing up,
        posting a ride, tapping contact, paying), plus anonymised screen recordings of some
        sessions, to find bugs and confusing screens. These are linked to your internal account ID
        only, never your phone number or name. Recordings hide everything you type and every
        phone-length number on screen, and never include photos or payment QR codes.
      </p>

      <h2>3. How We Use Your Information</h2>
      <ul>
        <li>Authenticate you via phone OTP and maintain your session</li>
        <li>Deliver and personalise the real-time ride leads feed</li>
        <li>Process your subscription payment and manage access</li>
        <li>Send city-targeted push notifications for new ride leads (with your permission)</li>
        <li>Detect and prevent fraud, abuse, spam, and duplicate ride leads</li>
        <li>Improve the platform through aggregated, anonymised analytics</li>
        <li>Respond to your support requests</li>
      </ul>

      <h2>4. Third-Party Services</h2>
      <p>
        We use the following third-party services, each governed by their own privacy policies:
      </p>
      <ul>
        <li>
          <strong>Firebase (Google)</strong> — Phone OTP authentication and push notifications
          (FCM). Google&apos;s Privacy Policy applies to data processed by Firebase.
        </li>
        <li>
          <strong>Cashfree Payments</strong> — Subscription payment processing. Cashfree&apos;s
          Privacy Policy applies to all payment data.
        </li>
        <li>
          <strong>Cloudflare R2</strong> — Secure cloud storage for profile pictures and border tax receipts (receipts are deleted 24 hours after the tax validity ends). Uploads are made through time-limited presigned URLs only — the storage bucket
          is never publicly accessible.
        </li>
        <li>
          <strong>Google Maps Platform</strong> — Shows the in-app map in the fuel finder and works
          out the road for route searches. The map loads from Google, which receives your device&apos;s
          IP address and the map area you view; route searches send only the start and end points,
          from our server. Google&apos;s Privacy Policy applies.
        </li>
        <li>
          <strong>PostHog</strong> — Product analytics and session recordings (see 2.5), hosted in
          the European Union. Data is not sold or used for advertising.
        </li>
      </ul>

      <h2>5. Data Retention</h2>
      <ul>
        <li>
          <strong>Account data:</strong> retained while your account is active, and for 30 days
          following an account deletion request, after which it is permanently deleted.
        </li>
        <li>
          <strong>Ride lead data:</strong> ride leads are automatically hard-deleted 12 hours after
          posting.
        </li>
        <li>
          <strong>Payment records:</strong> retained for 7 years as required under Indian financial
          regulations.
        </li>
        <li>
          <strong>Border tax receipts:</strong> the receipt file is deleted 24 hours after the tax
          validity ends; the filing record and receipt number stay with your account.
        </li>
        <li>
          <strong>Server logs:</strong> retained for 30 days, then automatically deleted.
        </li>
      </ul>

      <h2>6. Data Security</h2>
      <p>We implement the following security measures:</p>
      <ul>
        <li>Authentication tokens stored in httpOnly, Secure cookies — never in localStorage</li>
        <li>All data transmitted over HTTPS (TLS)</li>
        <li>Uploaded files accessible only via time-limited presigned URLs</li>
        <li>Role-based access control separating user and admin systems</li>
        <li>No PII (phone numbers, OTPs, payment credentials) recorded in server logs</li>
        <li>Rate limiting on OTP requests to prevent abuse</li>
      </ul>
      <p>
        Despite these measures, no transmission over the internet is 100% secure. We encourage you
        to keep your account credentials confidential.
      </p>

      <h2>7. Your Rights</h2>
      <ul>
        <li>
          <strong>Access:</strong> You may request a summary of the personal data we hold about you
          by contacting support@easecab.com.
        </li>
        <li>
          <strong>Correction:</strong> You can update your profile name, vehicle type, and
          preferences directly in the app.
        </li>
        <li>
          <strong>Deletion:</strong> You can request account deletion from Profile → Settings →
          Delete Account, or by emailing support@easecab.com. Deletion takes effect within 30 days
          and is irreversible.
        </li>
        <li>
          <strong>Push notification opt-out:</strong> You can withdraw push notification consent at
          any time in your device settings or the app notification settings.
        </li>
      </ul>

      <h2>8. Cookies</h2>
      <p>
        We use a single httpOnly session cookie for authentication. We do not use tracking cookies,
        advertising cookies, or any third-party cookies. No cookie consent banner is required
        because we use only strictly necessary session cookies. Our analytics (PostHog) keeps an
        anonymous ID in your browser&apos;s local storage, not in a cookie, and clears it when you
        log out.
      </p>

      <h2>9. Children&apos;s Privacy</h2>
      <p>
        EaseCab is intended for commercial vehicle operators aged 18 and above. We do not knowingly
        collect information from persons under 18. If we become aware that a minor has registered,
        we will delete the account promptly.
      </p>

      <h2>10. Changes to This Policy</h2>
      <p>
        We may update this Privacy Policy from time to time. We will notify you of material changes
        via an in-app notification at least 7 days before the change takes effect. Continued use of
        EaseCab after the effective date constitutes your acceptance of the updated policy. The
        &quot;Last Updated&quot; date at the top of this page reflects the most recent revision.
      </p>

      <h2>11. Contact Us</h2>
      <p>
        For any questions, concerns, or requests related to this Privacy Policy, please contact us
        at:
      </p>
      <p>
        <strong>Entity:</strong> {COMPANY.legalName}
        <br />
        <strong>Email:</strong> {COMPANY.email}
        <br />
        <strong>Phone:</strong> {COMPANY.phoneDisplay}
        <br />
        <strong>Platform:</strong> easecab.com
      </p>

      <h2>12. Governing Law</h2>
      <p>
        This Privacy Policy is governed by the Information Technology Act, 2000, the Information
        Technology (Reasonable Security Practices and Procedures and Sensitive Personal Data or
        Information) Rules, 2011, and other applicable laws of India. Any disputes arising out of
        this policy shall be subject to the jurisdiction of courts in Chandigarh, India.
      </p>
    </article>
  )
}
