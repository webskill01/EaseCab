import { COMPANY } from '@/config/company'

export const metadata = {
  title: 'Terms & Conditions — EaseCab',
}

export default function TermsAndConditions() {
  return (
    <article className="prose prose-gray max-w-none">
      <h1>Terms &amp; Conditions</h1>
      <p className="text-sm text-gray-500">
        Effective Date: May 30, 2026 &nbsp;·&nbsp; Last Updated: December 29, 2026
      </p>

      <h2>1. Acceptance of Terms</h2>
      <p>
        By accessing or using the EaseCab platform (easecab.com), you agree to be bound by these
        Terms &amp; Conditions (&quot;Terms&quot;). If you do not agree to these Terms, you must
        not use EaseCab.
      </p>
      <p>
        These Terms constitute a legally binding agreement between you and EaseCab. Please read
        them carefully.
      </p>

      <h2>2. Who Can Use EaseCab</h2>
      <p>EaseCab is exclusively a supply-side platform for:</p>
      <ul>
        <li>Taxi drivers operating commercial vehicles</li>
        <li>Vehicle owners and fleet operators</li>
        <li>Taxi vendors and travel agents arranging outstation or airport duties</li>
      </ul>
      <p>
        <strong>Passenger accounts are not offered.</strong> EaseCab does not provide a passenger
        ride-booking service. You must:
      </p>
      <ul>
        <li>Be at least 18 years of age</li>
        <li>Be legally authorised to operate or arrange commercial vehicle services in India</li>
        <li>Provide a valid Indian mobile number for authentication</li>
      </ul>
      <p>
        By registering, you represent and warrant that you meet all eligibility requirements above.
      </p>

      <h2>3. Account Registration and Security</h2>
      <ul>
        <li>
          You must register using a valid Indian mobile number. Authentication is via one-time
          password (OTP).
        </li>
        <li>
          You are responsible for maintaining the confidentiality of your account and must not
          share access with any third party.
        </li>
        <li>
          You must promptly notify us at support@easecab.com if you suspect unauthorised access to
          your account.
        </li>
        <li>
          EaseCab is not liable for any loss arising from your failure to secure your account.
        </li>
      </ul>

      <h2>4. Profile Requirement</h2>
      <p>
        To post your own ride leads, you must first complete your EaseCab profile — a profile photo,
        your name, a short description, your base city, your vehicle type, and the languages you
        speak. A complete profile is <strong>not</strong> required to view contact details on ride
        leads — viewing contacts requires only an active paid membership or 24 Hours Pass.
      </p>
      <p>
        <strong>EaseCab does not verify the identity of any driver or vendor.</strong> We do not
        check government documents, we do not operate a trust or verification badge, and a complete
        profile is not a statement that we have vetted that person. Every user is responsible for
        satisfying themselves about whoever they deal with.
      </p>
      <p>
        You confirm that the details in your profile are accurate and genuine and describe you.
        False or impersonating profiles will result in immediate account suspension and may be
        reported to relevant authorities.
      </p>

      <h2>5. Subscription and Pricing</h2>
      <h3>5.1 Free Access</h3>
      <p>
        Viewing the ride leads feed and posting your own ride leads are <strong>free</strong> and
        require no payment. Posting requires a complete profile (see section 4).
      </p>

      <h3>5.2 Paid Membership</h3>
      <p>
        Revealing a poster&apos;s contact number requires a paid, prepaid membership. Plans:{' '}
        <strong>₹149 for 30 days</strong>, <strong>₹399 for 90 days</strong>,{' '}
        <strong>₹749 for 180 days</strong> or <strong>₹1,199 for 365 days</strong>. Each is a
        one-time payment; nothing renews automatically.
      </p>

      <h3>5.2A 24 Hours Pass</h3>
      <p>
        If you do not have an active membership, you can buy a <strong>24 Hours Pass for ₹49</strong>. It
        unlocks, for <strong>24 hours</strong> from the moment payment succeeds, the same in-app
        features as a membership (including contact numbers and Border Tax Filing), except our
        WhatsApp groups, which remain for members only. It is a one-time payment and nothing renews
        automatically. Buying another 24 Hours Pass while one is running adds 24 hours to its end. A Day
        Pass is not a membership: its hours are not added to any membership you buy later, and it
        does not count towards referral rewards.
      </p>

      <h3>5.3 Renewal and Stacking</h3>
      <p>
        If you renew before your current subscription expires, the remaining days are added to your
        new plan period. Early renewal stacks — it does not reset your expiry date. 24 Hours Passes stack
        the same way with each other (section 5.2A).
      </p>

      <h3>5.4 Billing</h3>
      <p>
        Payments are processed by Cashfree Payments. By subscribing, you authorise Cashfree to charge your
        chosen payment method on your behalf. You are responsible for ensuring your payment method
        remains valid.
      </p>

      <h3>5.5 No Refunds</h3>
      <p>
        Subscription and 24 Hours Pass fees are non-refundable except as required by applicable Indian law. If you
        cancel mid-period, your access continues until the end of the paid period. No credit or
        proration is issued for unused days.
      </p>

      <h3>5.6 Pricing Changes</h3>
      <p>
        We may change subscription pricing. We will provide at least 30 days&apos; notice via
        in-app notification before any price increase takes effect on your account.
      </p>

      <h2>6. What EaseCab Provides</h2>
      <p>EaseCab provides:</p>
      <ul>
        <li>A real-time feed of taxi ride leads sourced from WhatsApp groups</li>
        <li>Automated deduplication to reduce repeated leads</li>
        <li>City-based filtering and targeted push notifications for new leads</li>
        <li>In-app contact (phone number reveal) for subscribed members and 24 Hours Pass holders</li>
        <li>Ability to post your own rides (24-hour visibility)</li>
      </ul>

      <h2>6A. Border Tax Filing</h2>
      <p>
        EaseCab can fill the state border (checkpost) tax form for you on the government Parivahan
        checkpost portal, in the states shown in the app. When you use it:
      </p>
      <ul>
        <li>
          EaseCab only fills the form, using the vehicle number and trip details you enter
          (state, checkpost, dates, seats, permit type and distance). The portal reads your owner
          and vehicle details from Vahan.
        </li>
        <li>
          You pay the tax yourself, from your own UPI app, directly to the state treasury. EaseCab
          does not collect, hold or receive the tax amount and takes no commission on it.
        </li>
        <li>
          Filing is free for members and 24 Hours Pass holders. Everyone else pays a{' '}
          <strong>service fee of ₹25 per filing</strong> to EaseCab, before the filing starts. This
          fee is for filling the form only; it is separate from the tax. If the filing fails, expires
          or is cancelled, the fee carries over to your next filing at no charge.
        </li>
        <li>
          The receipt is issued by the government portal. Its records are final. EaseCab keeps a
          copy of the receipt in the app only until 24 hours after the tax validity ends, then
          deletes it. Save it to your phone if you need it later.
        </li>
        <li>
          You are responsible for the details you enter and for your vehicle&apos;s papers
          (registration class, PUC, fitness, permit). If the portal refuses a filing for these
          reasons, no money is taken.
        </li>
        <li>
          Do not pay again on the portal for a filing you have already paid. A payment you start on
          the portal outside EaseCab can lock the vehicle on the portal for a while.
        </li>
        <li>
          EaseCab is not affiliated with, authorised by or acting for any government department.
          Tax amounts, rules and portal availability are set by each state and may change without
          notice.
        </li>
      </ul>

      <h2>7. What EaseCab Does Not Guarantee</h2>
      <p>EaseCab is an information and communication platform. We do not guarantee:</p>
      <ul>
        <li>The accuracy, completeness, or timeliness of any individual ride lead</li>
        <li>Availability of leads in any specific city or time period</li>
        <li>That any contact will result in a booking or payment</li>
        <li>Any level of earnings or revenue from using the platform</li>
        <li>Uninterrupted, error-free availability of the platform at all times</li>
      </ul>
      <p>
        Ride leads are sourced from user-generated WhatsApp messages. EaseCab is not responsible
        for the accuracy of lead details posted by third parties.
      </p>
      <p>
        EaseCab does not collect fares, commissions or advances and is not a party to any
        arrangement between users. Do not pay advance commission to any agent or driver. After
        completing a duty, drivers are responsible for collecting the fare directly from the
        customer in cash or UPI. EaseCab is not responsible for any fraud, loss or dispute arising
        from such dealings.
      </p>

      <h2>8. Soft Gate Policy</h2>
      <p>
        Users who have not subscribed or completed their profile may view the ride feed at all times. Access
        restrictions apply only at specific action points:
      </p>
      <ul>
        <li>
          <strong>Viewing a contact number:</strong> requires an active paid membership or 24 Hours Pass
        </li>
        <li>
          <strong>Posting a ride:</strong> requires a complete profile
        </li>
      </ul>
      <p>
        Browsing the feed does not constitute access to premium features. No premium action is
        performed without your confirmation.
      </p>

      <h2>9. Prohibited Conduct</h2>
      <p>You must not:</p>
      <ul>
        <li>Post false, misleading, inaccurate, or abusive ride leads</li>
        <li>Use the platform to solicit passengers directly as a ride-hailing service</li>
        <li>Share your login credentials or account access with any other person</li>
        <li>
          Use automated scripts, bots, or crawlers to access or scrape the platform or its data
        </li>
        <li>Attempt to reverse engineer, decompile, or circumvent any platform security measure</li>
        <li>Submit false, impersonating or fraudulent profile details</li>
        <li>Harass, threaten, or abuse other users</li>
        <li>Use the platform for any purpose that violates Indian law</li>
        <li>Resell, redistribute, or commercially exploit ride lead data</li>
      </ul>

      <h2>10. Ride Lead Content</h2>
      <p>
        Ride leads are sourced from a WhatsApp group and posted by real operators. EaseCab
        processes and deduplicates these leads but does not create or verify their content.
      </p>
      <p>
        When you post a ride on EaseCab, you confirm the information is accurate, the ride is
        genuine, and you have the authority to offer it.
      </p>
      <p>
        EaseCab reserves the right to remove any posted ride that violates these Terms or is
        reported as inaccurate.
      </p>

      <h2>11. Account Suspension and Termination</h2>
      <p>EaseCab may suspend or permanently terminate your account without prior notice if you:</p>
      <ul>
        <li>Violate any provision of these Terms</li>
        <li>Submit false, impersonating or fraudulent profile details</li>
        <li>Engage in abusive, fraudulent, or spammy behaviour</li>
        <li>Attempt to manipulate or game the ride lead feed</li>
        <li>Use the platform in a manner harmful to other users or the platform&apos;s integrity</li>
      </ul>
      <p>
        Upon termination, your right to use the platform ceases immediately. No refund is issued
        for remaining subscription days. You may appeal a suspension by contacting
        support@easecab.com.
      </p>

      <h2>12. Intellectual Property</h2>
      <p>
        All content, branding, design, code, and features of EaseCab are the exclusive property of
        EaseCab. You may not use our name, logo, or any platform content without prior written
        permission. These Terms do not grant you any intellectual property licence beyond the right
        to use the platform as a registered user.
      </p>

      <h2>13. Limitation of Liability</h2>
      <p>
        To the maximum extent permitted by applicable Indian law, EaseCab&apos;s total liability
        for any claim arising from your use of the platform is limited to the subscription amount
        you paid in the 30 days immediately preceding the claim.
      </p>
      <p>
        EaseCab is not liable for any indirect, incidental, special, consequential, or punitive
        damages, including loss of income, loss of data, or loss of business opportunity, even if
        advised of the possibility of such damages.
      </p>
      <p>
        EaseCab is a platform intermediary and is not party to any transaction, agreement, or
        dispute between drivers and ride requesters.
      </p>

      <h2>14. Indemnification</h2>
      <p>
        You agree to indemnify, defend, and hold EaseCab harmless from any claims, liabilities,
        damages, costs, and expenses (including reasonable legal fees) arising from:
      </p>
      <ul>
        <li>Your violation of these Terms</li>
        <li>Your misuse of the platform</li>
        <li>False, impersonating or fraudulent profile details</li>
        <li>Disputes between you and other users or third parties</li>
        <li>Any content you post on the platform</li>
      </ul>

      <h2>15. Disclaimer of Warranties</h2>
      <p>
        EaseCab is provided on an &quot;as is&quot; and &quot;as available&quot; basis without
        warranties of any kind, express or implied, including merchantability, fitness for a
        particular purpose, or non-infringement. We do not warrant that the platform will be
        uninterrupted, error-free, or free of viruses or other harmful components.
      </p>

      <h2>16. Changes to These Terms</h2>
      <p>
        We may update these Terms from time to time. We will notify you of material changes via an
        in-app notification at least 7 days before they take effect. Continued use of EaseCab after
        the effective date of the updated Terms constitutes your acceptance. If you do not agree to
        the updated Terms, you must stop using the platform.
      </p>

      <h2>17. Governing Law and Dispute Resolution</h2>
      <p>
        These Terms are governed exclusively by the laws of India. Any disputes arising out of or
        in connection with these Terms or the use of EaseCab shall be subject to the exclusive
        jurisdiction of the courts in Chandigarh, India.
      </p>
      <p>
        We encourage you to contact us at support@easecab.com before initiating any legal
        proceedings. We will make a good-faith effort to resolve disputes amicably.
      </p>

      <h2>18. Contact Us</h2>
      <p>For questions, support, or concerns related to these Terms:</p>
      <p>
        <strong>Entity:</strong> {COMPANY.legalName}
        <br />
        <strong>Email:</strong> {COMPANY.email}
        <br />
        <strong>Phone:</strong> {COMPANY.phoneDisplay}
        <br />
        <strong>Platform:</strong> easecab.com
      </p>
    </article>
  )
}
