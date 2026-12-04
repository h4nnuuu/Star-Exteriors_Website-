const AUTHORIZED_ADMIN_EMAIL = "starexteriorworks@gmail.com";

function doPost(e) {
  try {
    const props = PropertiesService.getScriptProperties();
    const data = JSON.parse(e.postData.contents);

    const secret = props.getProperty("BACKEND_SECRET");

    if (!secret || data.secret !== secret) {
      return jsonResponse({
        success: false,
        message: "Unauthorized request"
      });
    }

    const action = String(data.action || "").trim();

    if (action === "register_device") {
      return jsonResponse(registerDevice(data));
    }
    if (action === "unregister_device") {
      return jsonResponse(unregisterDevice(data));
    }
    if (action === "test_notification") {
      return jsonResponse(sendTestNotification(data));
    }
    if (action === "get_enquiries") {
      return jsonResponse(getEnquiries(data));
    }
    if (action === "update_enquiry_status") {
      return jsonResponse(updateEnquiryStatus(data));
    }

    const name = String(data.name || "").trim();
    const mobile = String(data.mobile || "").trim();
    const location = String(data.location || "").trim();
    const purpose = String(data.purpose || "").trim();
    const details = String(data.details || "").trim();

    if (!name || !mobile || !location || !purpose) {
      throw new Error("Required fields are missing");
    }

    if (!/^\+?[0-9]{10,15}$/.test(mobile)) {
      throw new Error("Invalid mobile number");
    }

    if (
      name.length > 100 ||
      location.length > 200 ||
      purpose.length > 200 ||
      details.length > 2000
    ) {
      throw new Error("Input is too long");
    }

    const result = saveEnquiry({
      name, mobile, location, purpose, details
    });

    return jsonResponse(result);

  } catch (error) {
    console.error(error.message);

    return jsonResponse({
      success: false,
      message: "Unable to process enquiry"
    });
  }
}


function normalizeStoredToken(cellVal) {
  return String(cellVal || "").replace(/^'/, "").trim();
}


function isRegisteredAuthorizedDevice(token) {
  const props = PropertiesService.getScriptProperties();
  const ss = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID"));
  const sheet = ss.getSheetByName("AdminDevices");

  if (sheet && sheet.getLastRow() >= 2) {
    const values = sheet.getDataRange().getValues();
    for (let i = 1; i < values.length; i++) {
      const rowToken = normalizeStoredToken(values[i][0]);
      const rowEmail = normalizeStoredToken(values[i][3]).toLowerCase();
      if (rowToken === token && rowEmail === AUTHORIZED_ADMIN_EMAIL) {
        return true;
      }
    }
  }

  return props.getProperty("FCM_DEVICE_TOKEN") === token;
}


function registerDevice(data) {
  const adminEmail = String(data.adminEmail || "").trim().toLowerCase();
  if (adminEmail !== AUTHORIZED_ADMIN_EMAIL) {
    return { success: false, message: "Unauthorized admin account" };
  }

  const token = String(data.token || "").trim();
  if (!token || token.length < 20 || token.length > 4096) {
    return { success: false, message: "Invalid device token" };
  }

  const props = PropertiesService.getScriptProperties();
  const ss = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID"));
  let sheet = ss.getSheetByName("AdminDevices");
  if (!sheet) {
    sheet = ss.insertSheet("AdminDevices");
    sheet.appendRow(["Token", "Platform", "Device Label", "Admin Email", "Updated At"]);
  }

  const platform = String(data.platform || "web").trim().slice(0, 32);
  const label = String(data.deviceLabel || platform).trim().slice(0, 64);
  const now = new Date().toISOString();

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    sheet.getRange(sheet.getLastRow() + 1, 1, 1, 5).setNumberFormat("@");
    const values = sheet.getDataRange().getValues();
    let found = false;
    for (let i = 1; i < values.length; i++) {
      if (normalizeStoredToken(values[i][0]) === token) {
        sheet.getRange(i + 1, 1, 1, 5).setNumberFormat("@");
        sheet.getRange(i + 1, 2, 1, 4).setValues([[
          safeCell(platform),
          safeCell(label),
          safeCell(adminEmail),
          now
        ]]);
        found = true;
        break;
      }
    }
    if (!found) {
      sheet.appendRow([
        safeCell(token),
        safeCell(platform),
        safeCell(label),
        safeCell(adminEmail),
        now
      ]);
    }
    SpreadsheetApp.flush();
    props.setProperty("FCM_DEVICE_TOKEN", token);
  } finally {
    lock.releaseLock();
  }

  return { success: true, action: "register_device" };
}


function unregisterDevice(data) {
  const adminEmail = String(data.adminEmail || "").trim().toLowerCase();
  if (adminEmail !== AUTHORIZED_ADMIN_EMAIL) {
    return { success: false, message: "Unauthorized admin account" };
  }

  const token = String(data.token || "").trim();
  const props = PropertiesService.getScriptProperties();
  const ss = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID"));
  const sheet = ss.getSheetByName("AdminDevices");

  if (sheet && token) {
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const values = sheet.getDataRange().getValues();
      for (let i = values.length - 1; i >= 1; i--) {
        if (normalizeStoredToken(values[i][0]) === token) {
          sheet.deleteRow(i + 1);
        }
      }
      SpreadsheetApp.flush();
      if (props.getProperty("FCM_DEVICE_TOKEN") === token) {
        props.deleteProperty("FCM_DEVICE_TOKEN");
      }
    } finally {
      lock.releaseLock();
    }
  }

  return { success: true, action: "unregister_device" };
}


function sendTestNotification(data) {
  const adminEmail = String(data.adminEmail || "").trim().toLowerCase();
  if (adminEmail !== AUTHORIZED_ADMIN_EMAIL) {
    return { success: false, message: "Unauthorized admin account" };
  }

  const token = String(data.token || "").trim();
  if (!token) {
    return { success: false, message: "Missing device token" };
  }

  if (!isRegisteredAuthorizedDevice(token)) {
    return { success: false, message: "Device is not registered for authorized notifications" };
  }

  const sent = sendFcmToToken(
    token,
    "STAR EXTERIORS - Test Notification",
    "Push notifications are active for your authorized admin device."
  );

  if (!sent) {
    return { success: false, message: "FCM delivery failed" };
  }

  return { success: true, action: "test_notification" };
}


function formatIstTimestamp(dateObj) {
  if (!(dateObj instanceof Date) || isNaN(dateObj.getTime())) {
    return "";
  }
  return Utilities.formatDate(dateObj, "Asia/Kolkata", "dd MMM yyyy, hh:mm:ss a 'IST'");
}


function formatIstTimeOnly(dateObj) {
  if (!(dateObj instanceof Date) || isNaN(dateObj.getTime())) {
    return "";
  }
  return Utilities.formatDate(dateObj, "Asia/Kolkata", "hh:mm:ss a 'IST'");
}


function saveEnquiry(data) {
  const props = PropertiesService.getScriptProperties();

  const sheet = SpreadsheetApp.openById(
    props.getProperty("SPREADSHEET_ID")
  ).getSheetByName("Sheet1");

  if (!sheet) {
    throw new Error("Sheet1 not found");
  }

  const enquiryId = "STAR-" + Utilities.getUuid();
  const date = new Date();
  const submittedAtIst = formatIstTimestamp(date);
  const submittedTimeIst = formatIstTimeOnly(date);

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const row = sheet.getLastRow() + 1;

    sheet.getRange(row, 3, 1, 5).setNumberFormat("@");

    sheet.getRange(row, 1, 1, 8).setValues([[
      enquiryId,
      date,
      safeCell(data.name),
      safeCell(data.mobile),
      safeCell(data.location),
      safeCell(data.purpose),
      safeCell(data.details),
      "New"
    ]]);

    SpreadsheetApp.flush();

  } finally {
    lock.releaseLock();
  }

  let emailSent = false;
  let pushSent = false;

  try {
    sendEnquiryEmail(enquiryId, data, submittedAtIst);
    emailSent = true;
  } catch (error) {
    console.error("Email notification failed: " + (error && error.message ? error.message : "unknown"));
  }

  try {
    pushSent = sendPushNotification(enquiryId, submittedTimeIst);
  } catch (error) {
    console.error("Push notification failed: " + (error && error.message ? error.message : "unknown"));
  }

  return {
    success: true,
    enquiryId: enquiryId,
    submittedAtIst: submittedAtIst,
    emailSent: emailSent,
    pushSent: pushSent
  };
}


function getEnquiries(data) {
  const adminEmail = String(data.adminEmail || "").trim().toLowerCase();
  if (adminEmail !== AUTHORIZED_ADMIN_EMAIL) {
    return { success: false, message: "Unauthorized admin account" };
  }

  const props = PropertiesService.getScriptProperties();
  const sheet = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID")).getSheetByName("Sheet1");
  if (!sheet || sheet.getLastRow() < 1) {
    return { success: true, enquiries: [] };
  }

  const values = sheet.getDataRange().getValues();
  const enquiries = [];
  // Detect optional header row
  const startRow = (values.length > 0 && String(values[0][0]).toLowerCase().indexOf("enquiry") !== -1) ? 1 : 0;

  for (let i = values.length - 1; i >= startRow; i--) {
    const row = values[i];
    const id = normalizeStoredToken(row[0]);
    if (!id) continue;
    const rawDate = row[1];
    const parsedDate = rawDate instanceof Date ? rawDate : (rawDate ? new Date(rawDate) : null);
    const isoDate = (parsedDate && !isNaN(parsedDate.getTime())) ? parsedDate.toISOString() : String(rawDate || "");
    const submittedAtIst = (parsedDate && !isNaN(parsedDate.getTime())) ? formatIstTimestamp(parsedDate) : "";
    enquiries.push({
      enquiryId: id,
      date: isoDate,
      submittedAtIst: submittedAtIst,
      name: normalizeStoredToken(row[2]),
      mobile: normalizeStoredToken(row[3]),
      location: normalizeStoredToken(row[4]),
      purpose: normalizeStoredToken(row[5]),
      details: normalizeStoredToken(row[6]),
      status: normalizeStoredToken(row[7]) || "New"
    });
  }

  enquiries.sort(function (a, b) {
    const ta = a.date ? new Date(a.date).getTime() : 0;
    const tb = b.date ? new Date(b.date).getTime() : 0;
    return (isNaN(tb) ? 0 : tb) - (isNaN(ta) ? 0 : ta);
  });

  return { success: true, enquiries: enquiries };
}


function updateEnquiryStatus(data) {
  const adminEmail = String(data.adminEmail || "").trim().toLowerCase();
  if (adminEmail !== AUTHORIZED_ADMIN_EMAIL) {
    return { success: false, message: "Unauthorized admin account" };
  }

  const enquiryId = String(data.enquiryId || "").trim();
  const status = String(data.status || "").trim();
  const allowed = ["New", "Contacted", "In Progress", "Completed"];
  if (!enquiryId || allowed.indexOf(status) === -1) {
    return { success: false, message: "Invalid enquiry ID or status" };
  }

  const props = PropertiesService.getScriptProperties();
  const sheet = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID")).getSheetByName("Sheet1");
  if (!sheet) {
    return { success: false, message: "Sheet1 not found" };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const values = sheet.getDataRange().getValues();
    for (let i = 0; i < values.length; i++) {
      if (normalizeStoredToken(values[i][0]) === enquiryId) {
        sheet.getRange(i + 1, 8).setValue(status);
        SpreadsheetApp.flush();
        return { success: true, enquiryId: enquiryId, status: status };
      }
    }
  } finally {
    lock.releaseLock();
  }

  return { success: false, message: "Enquiry not found" };
}


function safeCell(value) {
  const text = String(value || "");

  return /^[=+\-@\t\r\n]/.test(text)
    ? "'" + text
    : text;
}


function sendEnquiryEmail(id, data, submittedAtIst) {
  const email = PropertiesService
    .getScriptProperties()
    .getProperty("NOTIFICATION_EMAIL");
  const timeText = submittedAtIst || formatIstTimestamp(new Date());

  MailApp.sendEmail({
    to: email,
    subject: "STAR EXTERIORS - New Customer Enquiry",
    body:
      "NEW CUSTOMER ENQUIRY\n\n" +
      "Enquiry ID: " + id + "\n" +
      "Submitted At: " + timeText + "\n" +
      "Customer Name: " + data.name + "\n" +
      "Mobile Number: " + data.mobile + "\n" +
      "Location: " + data.location + "\n" +
      "Purpose: " + data.purpose + "\n" +
      "Additional Details: " + data.details + "\n\n" +
      "Please contact the customer.\n\n" +
      "STAR EXTERIORS\n" +
      "Aluminium & Glass Works"
  });
}


function validateBackendConfig(requiredKeys) {
  const props = PropertiesService.getScriptProperties();
  const keys = Array.isArray(requiredKeys) && requiredKeys.length > 0
    ? requiredKeys
    : ["SPREADSHEET_ID", "NOTIFICATION_EMAIL", "FIREBASE_PROJECT_ID", "FCM_CLIENT_EMAIL", "FCM_PRIVATE_KEY"];
  const missing = [];
  for (let i = 0; i < keys.length; i++) {
    const v = String(props.getProperty(keys[i]) || "").trim();
    if (!v) missing.push(keys[i]);
  }
  if (missing.length > 0) {
    throw new Error("Missing required Script Properties: " + missing.join(", "));
  }
  return props;
}


function getFirebaseAccessToken() {
  const props = validateBackendConfig(["FCM_CLIENT_EMAIL", "FCM_PRIVATE_KEY"]);

  const email = String(props.getProperty("FCM_CLIENT_EMAIL") || "")
    .replace(/^["']|["']$/g, "")
    .trim();
  const rawKey = props.getProperty("FCM_PRIVATE_KEY");
  if (!email || !rawKey) {
    throw new Error("Missing FCM_CLIENT_EMAIL or FCM_PRIVATE_KEY script property");
  }
  const key = String(rawKey)
    .replace(/^["']|["']$/g, "")
    .replace(/\\r\\n/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\r\n/g, "\n")
    .trim();

  const now = Math.floor(Date.now() / 1000);

  const encode = value =>
    Utilities.base64EncodeWebSafe(value)
      .replace(/=+$/, "");

  const header = encode(JSON.stringify({
    alg: "RS256",
    typ: "JWT"
  }));

  const payload = encode(JSON.stringify({
    iss: email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now - 30,
    exp: now + 3000
  }));

  const unsigned = header + "." + payload;

  const signature = encode(
    Utilities.computeRsaSha256Signature(unsigned, key)
  );

  const response = UrlFetchApp.fetch(
    "https://oauth2.googleapis.com/token",
    {
      method: "post",
      contentType: "application/x-www-form-urlencoded",
      payload: {
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: unsigned + "." + signature
      },
      muteHttpExceptions: true
    }
  );

  const statusCode = response.getResponseCode();
  const bodyText = response.getContentText() || "";
  if (statusCode !== 200) {
    let oauthErr = "HTTP " + statusCode;
    let oauthDesc = "";
    try {
      const parsed = JSON.parse(bodyText);
      if (parsed && parsed.error) {
        oauthErr += " (" + String(parsed.error) + ")";
      }
      if (parsed && parsed.error_description) {
        oauthDesc = " - " + String(parsed.error_description).slice(0, 200);
      }
    } catch (e) {}
    console.error("Firebase OAuth token error: " + oauthErr + oauthDesc);
    throw new Error("Firebase authentication failed: " + oauthErr + oauthDesc);
  }

  const parsedToken = JSON.parse(bodyText);
  if (!parsedToken || !parsedToken.access_token) {
    throw new Error("Firebase OAuth response missing access_token");
  }
  return parsedToken.access_token;
}


function removeUnregisteredDeviceToken(token) {
  const cleanToken = String(token || "").trim();
  if (!cleanToken) return;
  try {
    const props = PropertiesService.getScriptProperties();
    const ss = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID"));
    const sheet = ss.getSheetByName("AdminDevices");
    if (sheet && sheet.getLastRow() >= 2) {
      const lock = LockService.getScriptLock();
      lock.waitLock(10000);
      try {
        const values = sheet.getDataRange().getValues();
        for (let i = values.length - 1; i >= 1; i--) {
          if (normalizeStoredToken(values[i][0]) === cleanToken) {
            sheet.deleteRow(i + 1);
          }
        }
        SpreadsheetApp.flush();
      } finally {
        lock.releaseLock();
      }
    }
    if (props.getProperty("FCM_DEVICE_TOKEN") === cleanToken) {
      props.deleteProperty("FCM_DEVICE_TOKEN");
    }
  } catch (e) {
    console.error("Failed to clean up unregistered device token");
  }
}


function sendFcmToToken(deviceToken, title, body, enquiryId, submittedTime, cachedAccessToken) {
  const cleanToken = String(deviceToken || "").trim();
  if (!cleanToken) {
    console.error("FCM skipped: empty device token");
    return false;
  }

  const props = PropertiesService.getScriptProperties();
  const projectId = String(props.getProperty("FIREBASE_PROJECT_ID") || "").trim();
  if (!projectId) {
    throw new Error("Missing FIREBASE_PROJECT_ID script property");
  }

  const baseClickUrl = String(props.getProperty("ADMIN_NOTIFICATION_URL") || "https://starexteriors.in/admin/notifications").trim();
  const safeEnquiryId = enquiryId ? String(enquiryId).trim() : "";
  const safeSubmittedTime = submittedTime ? String(submittedTime).trim() : "";
  const clickUrl = safeEnquiryId ? (baseClickUrl + "?enquiryId=" + encodeURIComponent(safeEnquiryId)) : baseClickUrl;
  const originMatch = /^https:\/\/[^\/]+/i.exec(baseClickUrl);
  const iconUrl = (originMatch ? originMatch[0] : "https://starexteriors.in") + "/assets/icons/icon-192.png";
  const accessToken = cachedAccessToken || getFirebaseAccessToken();

  const url =
    "https://fcm.googleapis.com/v1/projects/" +
    encodeURIComponent(projectId) + "/messages:send";

  const safeTitle = String(title || "STAR EXTERIORS - New Enquiry");
  const safeBody = String(body || "A new customer enquiry has arrived. Check your enquiries.");

  const messageObj = {
    token: cleanToken,
    notification: {
      title: safeTitle,
      body: safeBody
    },
    webpush: {
      notification: {
        title: safeTitle,
        body: safeBody,
        icon: iconUrl
      },
      fcm_options: {
        link: clickUrl
      }
    }
  };
  if (safeEnquiryId || safeSubmittedTime) {
    messageObj.data = {};
    if (safeEnquiryId) messageObj.data.enquiryId = safeEnquiryId;
    if (safeSubmittedTime) messageObj.data.submittedTime = safeSubmittedTime;
  }

  const response = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    headers: {
      Authorization: "Bearer " + accessToken
    },
    payload: JSON.stringify({ message: messageObj }),
    muteHttpExceptions: true
  });

  const statusCode = response.getResponseCode();
  if (statusCode === 200) {
    return true;
  }

  let errCode = String(statusCode);
  let fcmErrorCode = "";
  let safeMsg = "FCM request rejected";
  try {
    const parsed = JSON.parse(response.getContentText() || "{}");
    const errObj = parsed && parsed.error ? parsed.error : null;
    if (errObj) {
      if (errObj.status) errCode = String(errObj.status);
      if (errObj.message) safeMsg = String(errObj.message).slice(0, 200);
      if (Array.isArray(errObj.details)) {
        for (let d = 0; d < errObj.details.length; d++) {
          if (errObj.details[d] && errObj.details[d].errorCode) {
            fcmErrorCode = String(errObj.details[d].errorCode);
            break;
          }
        }
      }
    }
  } catch (e) {}

  console.error(
    "FCM HTTP " + statusCode +
    " status=" + errCode +
    (fcmErrorCode ? (" fcmError=" + fcmErrorCode) : "") +
    " message=" + safeMsg
  );

  if (fcmErrorCode === "UNREGISTERED" || (statusCode === 404 && errCode === "NOT_FOUND")) {
    removeUnregisteredDeviceToken(cleanToken);
  }

  return false;
}


function sendPushNotification(enquiryId, submittedTimeIst) {
  const props = PropertiesService.getScriptProperties();
  const tokens = [];

  try {
    const ss = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID"));
    const sheet = ss.getSheetByName("AdminDevices");
    if (sheet && sheet.getLastRow() >= 2) {
      const values = sheet.getDataRange().getValues();
      for (let i = 1; i < values.length; i++) {
        const t = normalizeStoredToken(values[i][0]);
        const email = normalizeStoredToken(values[i][3]).toLowerCase();
        if (t && email === AUTHORIZED_ADMIN_EMAIL && tokens.indexOf(t) === -1) {
          tokens.push(t);
        }
      }
    }
  } catch (e) {
    console.error("AdminDevices lookup failed: " + (e && e.message ? e.message : "unknown"));
  }

  const fallbackToken = String(props.getProperty("FCM_DEVICE_TOKEN") || "").trim();
  if (fallbackToken && tokens.indexOf(fallbackToken) === -1) {
    tokens.push(fallbackToken);
  }

  if (tokens.length === 0) {
    console.log("Push pending: No mobile registered");
    return false;
  }

  const accessToken = getFirebaseAccessToken();
  let anySent = false;
  const timeText = submittedTimeIst || formatIstTimeOnly(new Date());
  const pushBody = timeText
    ? ("A new customer enquiry arrived at " + timeText + ". Check your enquiries.")
    : "A new customer enquiry has arrived. Check your enquiries.";
  for (let i = 0; i < tokens.length; i++) {
    try {
      const ok = sendFcmToToken(
        tokens[i],
        "STAR EXTERIORS - New Enquiry",
        pushBody,
        enquiryId || "",
        timeText,
        accessToken
      );
      if (ok) anySent = true;
    } catch (err) {
      console.error("FCM delivery exception for a registered device: " + (err && err.message ? err.message : "unknown"));
    }
  }
  return anySent;
}


function jsonResponse(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}


function testFirebaseConnection() {
  const props = validateBackendConfig(["FIREBASE_PROJECT_ID", "FCM_CLIENT_EMAIL", "FCM_PRIVATE_KEY"]);
  const projectId = String(props.getProperty("FIREBASE_PROJECT_ID") || "").trim();
  getFirebaseAccessToken();
  const result = {
    success: true,
    projectId: projectId,
    oauthStatus: "OK"
  };
  console.log(JSON.stringify(result));
  return result;
}


function testPushNotification() {
  const props = validateBackendConfig(["SPREADSHEET_ID", "FIREBASE_PROJECT_ID", "FCM_CLIENT_EMAIL", "FCM_PRIVATE_KEY"]);
  const tokens = [];

  const ss = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID"));
  const sheet = ss.getSheetByName("AdminDevices");
  if (sheet && sheet.getLastRow() >= 2) {
    const values = sheet.getDataRange().getValues();
    for (let i = 1; i < values.length; i++) {
      const t = normalizeStoredToken(values[i][0]);
      const email = normalizeStoredToken(values[i][3]).toLowerCase();
      if (t && email === AUTHORIZED_ADMIN_EMAIL && tokens.indexOf(t) === -1) {
        tokens.push(t);
      }
    }
  }

  const fallbackToken = String(props.getProperty("FCM_DEVICE_TOKEN") || "").trim();
  if (fallbackToken && tokens.indexOf(fallbackToken) === -1) {
    tokens.push(fallbackToken);
  }

  if (tokens.length === 0) {
    const emptyRes = { success: false, registeredDeviceCount: 0, deliveredCount: 0, message: "No registered devices found" };
    console.log(JSON.stringify(emptyRes));
    return emptyRes;
  }

  const accessToken = getFirebaseAccessToken();
  const timeText = formatIstTimeOnly(new Date());
  let deliveredCount = 0;
  let failedCount = 0;

  for (let i = 0; i < tokens.length; i++) {
    try {
      const ok = sendFcmToToken(
        tokens[i],
        "STAR EXTERIORS - Push Test",
        "Diagnostic push test at " + timeText + ".",
        "",
        timeText,
        accessToken
      );
      if (ok) {
        deliveredCount += 1;
      } else {
        failedCount += 1;
      }
    } catch (err) {
      failedCount += 1;
      console.error("Push test exception: " + (err && err.message ? err.message : "unknown"));
    }
  }

  const result = {
    success: deliveredCount > 0,
    registeredDeviceCount: tokens.length,
    deliveredCount: deliveredCount,
    failedCount: failedCount,
    testedAtIst: timeText
  };
  console.log(JSON.stringify(result));
  return result;
}


function testCompleteBackend() {
  const result = saveEnquiry({
    name: "Final Test Customer",
    mobile: "0000000000",
    location: "Vijayawada",
    purpose: "Aluminium and Glass Works",
    details: "Complete backend testing only"
  });


  console.log(JSON.stringify(result));
}
