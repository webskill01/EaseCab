'use strict';

const { z } = require('zod');
const {
  REVIEW_ACTION, ADMIN_VERIFICATIONS, REPORT_ACTION, ADMIN_REPORTS,
  USER_ACTION, ADMIN_USERS, USER_PLAN_FILTER, USER_JOINED_FILTER, CITY_STRING_ACTION, ADMIN_CITY_STRINGS,
  UNRESOLVED_RIDE_ACTION, UNRESOLVED_RIDE_SIDE, ADMIN_UNRESOLVED_RIDES,
  USER_REPORT_ACTION, ADMIN_USER_REPORTS, ADMIN_BOT_FILTERS, ADMIN_WA_GROUPS, WA_GROUP_STATUS, ADMIN_FOUNDER_PAYMENTS, ADMIN_RENEWALS, ADMIN_COMPLIMENTARY, ADMIN_SORT, USER_SORT,
} = require('../constants/admin');
const { BOT_FILTER_LIST } = require('../constants/botFilters');
const { WA_INVITE_STATUS, WA_INVITES } = require('../constants/waInvites');
const { VERIFICATION_STATUS } = require('../constants/enums');

/**
 * Admin request schemas (CLAUDE.md §5 — Zod validates every external input).
 * Validated by the `validate` middleware; handlers read `req.valid.{body,query,
 * params}`. Unknown keys are stripped (default), never rejected.
 */
const adminLoginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(200),
});

/** Offset pagination for the verifications queue (admin-only, §8). */
const adminVerificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(ADMIN_VERIFICATIONS.MAX_PAGE_SIZE).default(ADMIN_VERIFICATIONS.PAGE_SIZE),
});

/** Per-document approve/reject; a reason is mandatory when rejecting. */
const adminReviewActionSchema = z
  .object({
    action: z.enum([REVIEW_ACTION.APPROVE, REVIEW_ACTION.REJECT]),
    rejectionReason: z.string().trim().min(1).max(ADMIN_VERIFICATIONS.REJECTION_REASON_MAX).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.action === REVIEW_ACTION.REJECT && !v.rejectionReason) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['rejectionReason'], message: 'rejectionReason required when rejecting' });
    }
  });

/** Manual verified-driver badge toggle (User.verificationStatus). */
const adminBadgeSchema = z.object({
  status: z.enum([VERIFICATION_STATUS.APPROVED, VERIFICATION_STATUS.REJECTED, VERIFICATION_STATUS.NONE]),
});

const adminSubmissionIdParamSchema = z.object({ id: z.string().uuid() });
const adminUserIdParamSchema = z.object({ userId: z.string().uuid() });

/** Offset pagination + open/resolved filter for the ride-reports queue (Step 24c). */
const adminReportsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(ADMIN_REPORTS.MAX_PAGE_SIZE).default(ADMIN_REPORTS.PAGE_SIZE),
  status: z.enum(['open', 'resolved']).default('open'),
});

/** Dismiss the report, or remove (take down) the reported ride. */
const adminReportActionSchema = z.object({
  action: z.enum([REPORT_ACTION.DISMISS, REPORT_ACTION.REMOVE]),
});

const adminReportIdParamSchema = z.object({ id: z.string().uuid() });

/** Offset pagination + free-text + status filter for the user directory (Step 24d). */
const adminUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(ADMIN_USERS.MAX_PAGE_SIZE).default(ADMIN_USERS.PAGE_SIZE),
  q: z.string().trim().min(1).max(100).optional(),
  status: z.enum(['active', 'deleted', 'all']).default('active'),
  plan: z.enum(Object.values(USER_PLAN_FILTER)).default(USER_PLAN_FILTER.ALL),
  joined: z.enum(Object.values(USER_JOINED_FILTER)).default(USER_JOINED_FILTER.ALL),
  sort: z.enum(Object.values(USER_SORT)).default(USER_SORT.NEWEST),
});

/** Soft-delete or restore a user (flag only). */
const adminUserActionSchema = z.object({
  action: z.enum([USER_ACTION.DELETE, USER_ACTION.RESTORE]),
});

/** Offset pagination for the unresolved city-string queue (Step 24e). */
const adminCityStringsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(ADMIN_CITY_STRINGS.MAX_PAGE_SIZE).default(ADMIN_CITY_STRINGS.PAGE_SIZE),
});

/** Resolve (alias to a city) or dismiss; a cityId is mandatory when resolving. */
const adminCityStringActionSchema = z
  .object({
    action: z.enum([CITY_STRING_ACTION.RESOLVE, CITY_STRING_ACTION.DISMISS]),
    cityId: z.string().uuid().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.action === CITY_STRING_ACTION.RESOLVE && !v.cityId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['cityId'], message: 'cityId required when resolving' });
    }
  });

const adminCityStringIdParamSchema = z.object({ id: z.string().uuid() });

/** Offset pagination for the unresolved-rides queue (rides missing a pickup/drop city). */
const adminUnresolvedRidesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(ADMIN_UNRESOLVED_RIDES.MAX_PAGE_SIZE).default(ADMIN_UNRESOLVED_RIDES.PAGE_SIZE),
});

/** Set a missing city (side + cityId both required) or hide the ride. */
const adminUnresolvedRideActionSchema = z
  .object({
    action: z.enum([UNRESOLVED_RIDE_ACTION.SET_CITY, UNRESOLVED_RIDE_ACTION.HIDE]),
    side: z.enum([UNRESOLVED_RIDE_SIDE.PICKUP, UNRESOLVED_RIDE_SIDE.DROP]).optional(),
    cityId: z.string().uuid().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.action === UNRESOLVED_RIDE_ACTION.SET_CITY) {
      if (!v.side) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['side'], message: 'side required when setting a city' });
      if (!v.cityId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['cityId'], message: 'cityId required when setting a city' });
    }
  });

const adminUnresolvedRideIdParamSchema = z.object({ id: z.string().uuid() });

/** Offset pagination for the user-reports queue (P13-13 #5). The queue is just the
 * users with open (unreviewed) reports, so there's no open/resolved toggle. */
const adminUserReportsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(ADMIN_USER_REPORTS.MAX_PAGE_SIZE).default(ADMIN_USER_REPORTS.PAGE_SIZE),
});

/** Reinstate the user (clear flaggedAt), or uphold the flag (keep them hidden). */
const adminUserReportActionSchema = z.object({
  action: z.enum([USER_REPORT_ACTION.REINSTATE, USER_REPORT_ACTION.UPHOLD]),
});

const adminUserReportUserIdParamSchema = z.object({ userId: z.string().uuid() });

/** Bot filter list query (Phase 17.4): one list at a time, optional substring search. */
const adminBotFiltersQuerySchema = z.object({
  list: z.enum(Object.values(BOT_FILTER_LIST)),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(ADMIN_BOT_FILTERS.MAX_PAGE_SIZE).default(ADMIN_BOT_FILTERS.PAGE_SIZE),
  q: z.string().trim().min(1).max(100).optional(),
});

/** Add an entry. For phone/sender lists `value` may be a comma/space list of numbers. */
const adminBotFilterCreateSchema = z.object({
  list: z.enum(Object.values(BOT_FILTER_LIST)),
  value: z.string().trim().min(1).max(ADMIN_BOT_FILTERS.VALUE_MAX),
});

const adminBotFilterIdParamSchema = z.object({ id: z.string().uuid() });

/** WhatsApp groups list (Phase 18): search by name/JID, filter by ingest switch. */
const adminWaGroupsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(ADMIN_WA_GROUPS.MAX_PAGE_SIZE).default(ADMIN_WA_GROUPS.PAGE_SIZE),
  q: z.string().trim().min(1).max(100).optional(),
  status: z.enum(Object.values(WA_GROUP_STATUS)).default(WA_GROUP_STATUS.ALL),
});

/** Switch one group's ingest on/off and/or its direct-duty routing (Phase 28). */
const adminWaGroupToggleSchema = z
  .object({ enabled: z.boolean().optional(), directDuty: z.boolean().optional() })
  .strict()
  .refine((b) => b.enabled !== undefined || b.directDuty !== undefined, { message: 'nothing to update' });

/** Switch many groups at once — every group, or only those matching `q`. */
const adminWaGroupBulkSchema = z.object({
  enabled: z.boolean(),
  q: z.string().trim().min(1).max(100).optional(),
});

const adminWaGroupIdParamSchema = z.object({ id: z.string().uuid() });

/** Caught group links (Phase 29): one status tab, optional name search. */
const adminWaInvitesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(WA_INVITES.MAX_PAGE_SIZE).default(WA_INVITES.PAGE_SIZE),
  q: z.string().trim().min(1).max(100).optional(),
  status: z.enum(Object.values(WA_INVITE_STATUS)).default(WA_INVITE_STATUS.NEW),
});

/** Avoid a link, or put an avoided one back to new. joined/invalid are the bot's to set. */
const adminWaInvitePatchSchema = z
  .object({ status: z.enum([WA_INVITE_STATUS.NEW, WA_INVITE_STATUS.REQUESTED, WA_INVITE_STATUS.LATER, WA_INVITE_STATUS.AVOIDED]) })
  .strict();

/** Switch one session's auto-join of caught links on or off. */
const adminWaInviteAutoJoinSchema = z.object({ slot: z.string().trim().min(1).max(40), on: z.boolean() }).strict();

/** Founder payments list (offset, admin §8). */
const adminFounderPaymentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(ADMIN_FOUNDER_PAYMENTS.MAX_PAGE_SIZE).default(ADMIN_FOUNDER_PAYMENTS.PAGE_SIZE),
  q: z.string().trim().min(1).max(100).optional(),
  status: z.enum(Object.values(ADMIN_FOUNDER_PAYMENTS.FILTER)).default(ADMIN_FOUNDER_PAYMENTS.FILTER.ALL),
  sort: z.enum(Object.values(ADMIN_SORT)).default(ADMIN_SORT.NEWEST),
});

const adminRenewalsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(ADMIN_RENEWALS.MAX_PAGE_SIZE).default(ADMIN_RENEWALS.PAGE_SIZE),
  q: z.string().trim().max(ADMIN_RENEWALS.SEARCH_MAX).default(''),
  nth: z.enum(Object.values(ADMIN_RENEWALS.NTH)).default(ADMIN_RENEWALS.NTH.ALL),
  sort: z.enum(Object.values(ADMIN_RENEWALS.SORT)).default(ADMIN_RENEWALS.SORT.NEWEST),
});

const adminRenewalCalendarQuerySchema = z.object({ month: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/) });
const adminRenewalDayQuerySchema = z.object({ date: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/) });

const adminFounderPaymentIdParamSchema = z.object({ paymentId: z.string().uuid() });

/** Link a founder payment to a member. Accepts "98765 43210", "919876543210", "+91 98765-43210". */
const adminFounderPaymentLinkSchema = z.object({
  phone: z.string().trim().max(20)
    .transform((v) => v.replace(/\D/g, '').replace(/^(?:91|0)?(\d{10})$/, '+91$1'))
    .pipe(z.string().regex(/^\+91[6-9]\d{9}$/, 'enter a 10-digit mobile number')),
  grantMembership: z.boolean().default(true),
});

/** Add a free member: same phone parsing as founder-payment links. */
const adminComplimentaryCreateSchema = z.object({
  phone: adminFounderPaymentLinkSchema.shape.phone,
  months: z.number().int().min(0).max(ADMIN_COMPLIMENTARY.MAX_MONTHS),
  label: z.string().trim().max(ADMIN_COMPLIMENTARY.LABEL_MAX).optional(),
  note: z.string().trim().max(ADMIN_COMPLIMENTARY.NOTE_MAX).optional(),
  // IST day the free plan started (a direct payer added late). Not in the future.
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((d) => !Number.isNaN(Date.parse(d)) && Date.parse(`${d}T00:00:00+05:30`) <= Date.now(), 'Start date cannot be in the future')
    .optional(),
});

const adminComplimentaryUserParamSchema = z.object({ userId: z.string().uuid() });

module.exports = {
  adminComplimentaryCreateSchema,
  adminComplimentaryUserParamSchema,
  adminFounderPaymentsQuerySchema,
  adminRenewalsQuerySchema,
  adminRenewalCalendarQuerySchema,
  adminRenewalDayQuerySchema,
  adminFounderPaymentIdParamSchema,
  adminFounderPaymentLinkSchema,
  adminBotFiltersQuerySchema,
  adminBotFilterCreateSchema,
  adminBotFilterIdParamSchema,
  adminWaGroupsQuerySchema,
  adminWaGroupToggleSchema,
  adminWaGroupBulkSchema,
  adminWaGroupIdParamSchema,
  adminWaInvitesQuerySchema,
  adminWaInvitePatchSchema,
  adminWaInviteAutoJoinSchema,
  adminLoginSchema,
  adminVerificationsQuerySchema,
  adminReviewActionSchema,
  adminBadgeSchema,
  adminSubmissionIdParamSchema,
  adminUserIdParamSchema,
  adminReportsQuerySchema,
  adminReportActionSchema,
  adminReportIdParamSchema,
  adminUsersQuerySchema,
  adminUserActionSchema,
  adminCityStringsQuerySchema,
  adminCityStringActionSchema,
  adminCityStringIdParamSchema,
  adminUnresolvedRidesQuerySchema,
  adminUnresolvedRideActionSchema,
  adminUnresolvedRideIdParamSchema,
  adminUserReportsQuerySchema,
  adminUserReportActionSchema,
  adminUserReportUserIdParamSchema,
};
