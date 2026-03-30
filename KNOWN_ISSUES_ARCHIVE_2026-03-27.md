# Known Issues Archive

**Archived On:** March 28, 2026
**Original Logged Date:** March 27, 2026
**Archive Status:** ✅ All 10 issues resolved — do not modify this file

This archive preserves the previously tracked known issues list that was fully resolved during the cleanup pass on March 28, 2026. See `KNOWN_ISSUES.md` for current active issues.

---

# Known Issues (Test-Observed)

**Date logged:** March 27, 2026

1. **Notification type enum missing: `stage_changed`, `interview_scheduled`**
   - **Observed in:** `applications.test.js`, `interviews.test.js`
   - **Symptom:** `Notification validation failed: type ... is not a valid enum value`
   - **Impact:** Production notifications for stage changes and interview scheduling are silently failing.
   - **Fix target:** `server/src/modules/notifications/notification.model.js` enum.

2. **Pre-employment approval triggers onboarding sync before employee exists**
   - **Observed in:** `preEmployment.test.js`
   - **Symptom:** `Pre-employment -> onboarding sync failed: Employee not found`
   - **Impact:** Onboarding sync may fail for approved applicants, aligning with the master flow gap.
   - **Fix target:** Pre-employment approval flow in `server/src/modules/preEmployment/preEmployment.service.js` and/or onboarding sync logic.

3. **Notification type enum missing: `pe_self_rated`, `pe_completed`, `pe_failed`**
   - **Observed in:** `performance.test.js`, `onboarding.test.js`
   - **Symptom:** `Notification validation failed: type ... is not a valid enum value`
   - **Impact:** Performance module notifications (self-rating submitted, PE completed, fail disposition) are silently failing.
   - **Fix target:** `server/src/modules/notifications/notification.model.js` enum.

4. **Activity log validation error during PIP resolution**
   - **Observed in:** `onboarding.test.js`
   - **Symptom:** `Log validation failed: action: Path \`action\` is required.`
   - **Impact:** Activity logging for PIP resolution may be dropping records.
   - **Fix target:** `server/src/middleware/activityLogger.js` and PIP resolution logging path in onboarding service/controller.

5. **Notification type enum missing: `request_submitted`, `request_updated`**
   - **Observed in:** `requests.test.js`
   - **Symptom:** `Notification validation failed: type ... is not a valid enum value`
   - **Impact:** Requests module notifications for submission/status updates are silently failing.
   - **Fix target:** `server/src/modules/notifications/notification.model.js` enum.

6. **Offboarding service references undefined `createNotificationSafe`**
   - **Observed in:** `offboarding.test.js`
   - **Symptom:** `Offboarding notification error: createNotificationSafe is not defined`
   - **Impact:** Admin/HR offboarding notifications are not sent and log an error on initiation.
   - **Fix target:** `server/src/modules/offboarding/offboarding.service.js`.

7. **Offboarding exitInterview.reason is optional in API but invalid in schema**
   - **Observed in:** local offboarding setup (fails when reason omitted).
   - **Symptom:** `Offboarding validation failed: exitInterview.reason: \`null\` is not a valid enum value`
   - **Impact:** Offboarding initiation can fail if reason is omitted.
   - **Fix target:** `server/src/modules/offboarding/offboarding.model.js` and/or `offboarding.service.js` (default reason handling).

8. **PE -> onboarding sync fails when employee record is missing**
   - **Observed in:** `performance.test.js` (full suite logs)
   - **Symptom:** `PE->onboarding completion sync failed: Employee not found`
   - **Impact:** PE acknowledgement may not update onboarding checklist if employee record is missing or not yet provisioned.
   - **Fix target:** `server/src/modules/performance/performance.service.js` and onboarding sync logic.

9. **Notification type enum missing: `announcement_posted`**
   - **Observed in:** `announcements.test.js` (bulk notification fan-out)
   - **Symptom:** `Notification validation failed: type ... is not a valid enum value`
   - **Impact:** Announcement notifications do not deliver to employees/HR.
   - **Fix target:** `server/src/modules/notifications/notification.model.js` enum.

10. **Notification type enum missing: `new_inquiry`**
   - **Observed in:** `inquiries.test.js`
   - **Symptom:** `Notification validation failed: type ... is not a valid enum value`
   - **Impact:** Admin/HR notifications for new inquiries are silently failing.
   - **Fix target:** `server/src/modules/notifications/notification.model.js` enum.
