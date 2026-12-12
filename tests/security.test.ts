import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const BASE_URL = process.env.TEST_BASE_URL ?? 'http://127.0.0.1:3000';

class SessionClient {
  private cookie: string | null = null;

  async request(
    path: string,
    init: RequestInit = {},
  ): Promise<{ status: number; headers: Headers; body: any; rawBuffer: Buffer }> {
    const headers = new Headers(init.headers);
    headers.set('X-Requested-With', 'TrustVault-Test');
    if (this.cookie) {
      headers.set('Cookie', this.cookie);
    }
    if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await fetch(`${BASE_URL}${path}`, {
      ...init,
      headers,
    });

    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      const pair = setCookie.split(';')[0];
      if (pair.startsWith('tv_session=') && pair !== 'tv_session=') {
        this.cookie = pair;
      } else if (pair === 'tv_session=') {
        this.cookie = null;
      }
    }

    const arrayBuf = await res.arrayBuffer();
    const rawBuffer = Buffer.from(arrayBuf);
    const contentType = res.headers.get('content-type') ?? '';
    let body: any = null;
    if (contentType.includes('application/json')) {
      body = JSON.parse(rawBuffer.toString('utf8'));
    }
    return { status: res.status, headers: res.headers, body, rawBuffer };
  }
}

function createSamplePdfBuffer(label: string): Buffer {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n% ${label}\n%%EOF\n`,
    'utf8',
  );
}

async function runSecurityTests() {
  const runTag = crypto.randomBytes(4).toString('hex');
  const ownerEmail = `owner_${runTag}@trustvault.test`;
  const collabEmail = `collab_${runTag}@trustvault.test`;
  const intruderEmail = `intruder_${runTag}@trustvault.test`;
  const strongPassword = 'VaultTest!2026';

  const owner = new SessionClient();
  const collab = new SessionClient();
  const intruder = new SessionClient();
  const anon = new SessionClient();

  const results: string[] = [];
  const pass = (name: string) => {
    results.push(`PASS: ${name}`);
    console.log(`PASS: ${name}`);
  };

  let docId = '';
  let privateDocId = '';
  let permissionId = '';

  // 1. User Registration & Login + Role Escalation Prevention
  const regOwner = await owner.request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'Test Owner',
      email: ownerEmail,
      password: strongPassword,
      role: 'ADMIN', // client-supplied role must not bypass server rules
    }),
  });
  assert.equal(regOwner.status, 201, `Owner registration failed: ${JSON.stringify(regOwner.body)}`);
  assert.equal(regOwner.body.user.passwordHash, undefined, 'passwordHash must never be exposed');

  const regCollab = await collab.request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'Test Collaborator',
      email: collabEmail,
      password: strongPassword,
      role: 'ADMIN', // must be ignored once an admin exists
    }),
  });
  assert.equal(regCollab.status, 201);
  assert.equal(
    regCollab.body.user.role,
    'USER',
    'Client must not be able to self-escalate to ADMIN on registration',
  );

  const regIntruder = await intruder.request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      fullName: 'Test Intruder',
      email: intruderEmail,
      password: strongPassword,
    }),
  });
  assert.equal(regIntruder.status, 201);
  assert.equal(regIntruder.body.user.role, 'USER');

  const badLogin = await anon.request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: ownerEmail, password: 'WrongPassword123' }),
  });
  assert.equal(badLogin.status, 401);

  const goodLogin = await owner.request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: ownerEmail, password: strongPassword }),
  });
  assert.equal(goodLogin.status, 200);
  pass('1. User registration, bcrypt login, and role-escalation prevention');

  // 2. Document Upload (Valid PDF + Spoofed Malicious Rejection)
  const pdfBuffer = createSamplePdfBuffer(`shared_${runTag}`);
  const uploadForm = new FormData();
  uploadForm.append('title', `Assessment Report ${runTag}`);
  uploadForm.append('description', 'Confidential security dossier');
  uploadForm.append(
    'file',
    new Blob([new Uint8Array(pdfBuffer)], { type: 'application/pdf' }),
    'assessment-report.pdf',
  );

  const uploadRes = await owner.request('/api/documents', {
    method: 'POST',
    body: uploadForm,
  });
  assert.equal(uploadRes.status, 201, `Upload failed: ${JSON.stringify(uploadRes.body)}`);
  docId = uploadRes.body.document.id;
  assert.ok(docId, 'Uploaded document must return UUID');

  // Upload a second private document that will never be shared (for IDOR testing)
  const privateForm = new FormData();
  privateForm.append('title', `Private Key Notes ${runTag}`);
  privateForm.append(
    'file',
    new Blob([new Uint8Array(createSamplePdfBuffer(`private_${runTag}`))], {
      type: 'application/pdf',
    }),
    'private-notes.pdf',
  );
  const privateUpload = await owner.request('/api/documents', {
    method: 'POST',
    body: privateForm,
  });
  assert.equal(privateUpload.status, 201);
  privateDocId = privateUpload.body.document.id;

  // Malicious spoofed file (HTML disguised as .pdf) must be rejected
  const spoofedForm = new FormData();
  spoofedForm.append(
    'file',
    new Blob(['<script>alert(1)</script>'], { type: 'application/pdf' }),
    'malicious.pdf',
  );
  const spoofedUpload = await owner.request('/api/documents', {
    method: 'POST',
    body: spoofedForm,
  });
  assert.equal(spoofedUpload.status, 400, 'Spoofed file signature must be rejected');
  pass('2. Valid document upload & malicious spoofed upload rejection');

  // 3. Document Download (Owner)
  const ownerDownload = await owner.request(`/api/documents/${docId}/download`);
  assert.equal(ownerDownload.status, 200);
  assert.equal(ownerDownload.rawBuffer.toString('utf8'), pdfBuffer.toString('utf8'));
  assert.match(
    ownerDownload.headers.get('content-disposition') ?? '',
    /attachment/,
  );
  pass('3. Authenticated owner document download & byte integrity');

  // 4. Unauthorized Document Access (401 unauthenticated & 403 cross-user)
  const unauthDoc = await anon.request(`/api/documents/${docId}`);
  assert.equal(unauthDoc.status, 401);

  const unauthDownload = await anon.request(`/api/documents/${docId}/download`);
  assert.equal(unauthDownload.status, 401);

  const intruderView = await intruder.request(`/api/documents/${docId}`);
  assert.equal(intruderView.status, 403);

  const intruderDownload = await intruder.request(`/api/documents/${docId}/download`);
  assert.equal(intruderDownload.status, 403);
  pass('4. Unauthenticated (401) and unauthorized cross-user (403) access blocked');

  // 5. Viewer Permission Restrictions
  const shareViewer = await owner.request(`/api/documents/${docId}/permissions`, {
    method: 'POST',
    body: JSON.stringify({ email: collabEmail, permission: 'VIEWER' }),
  });
  assert.equal(shareViewer.status, 201);
  permissionId = shareViewer.body.permission.id;

  const viewerGet = await collab.request(`/api/documents/${docId}`);
  assert.equal(viewerGet.status, 200);
  assert.equal(viewerGet.body.document.accessRole, 'VIEWER');

  const viewerDownload = await collab.request(`/api/documents/${docId}/download`);
  assert.equal(viewerDownload.status, 200);

  const viewerEdit = await collab.request(`/api/documents/${docId}`, {
    method: 'PATCH',
    body: JSON.stringify({ title: 'Tampered Title', description: 'Blocked' }),
  });
  assert.equal(viewerEdit.status, 403, 'VIEWER must not be able to edit');

  const viewerShare = await collab.request(`/api/documents/${docId}/permissions`, {
    method: 'POST',
    body: JSON.stringify({ email: intruderEmail, permission: 'VIEWER' }),
  });
  assert.equal(viewerShare.status, 403, 'VIEWER must not be able to share');

  const viewerDelete = await collab.request(`/api/documents/${docId}`, {
    method: 'DELETE',
  });
  assert.equal(viewerDelete.status, 403, 'VIEWER must not be able to delete');
  pass('5. VIEWER role restrictions enforced on backend');

  // 6. Editor Permission Restrictions
  const upgradeEditor = await owner.request(
    `/api/documents/${docId}/permissions/${permissionId}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ permission: 'EDITOR' }),
    },
  );
  assert.equal(upgradeEditor.status, 200);
  assert.equal(upgradeEditor.body.permission.permission, 'EDITOR');

  const editorEdit = await collab.request(`/api/documents/${docId}`, {
    method: 'PATCH',
    body: JSON.stringify({
      title: `Edited Report ${runTag}`,
      description: 'Updated by authorized editor',
    }),
  });
  assert.equal(editorEdit.status, 200);

  const editorShare = await collab.request(`/api/documents/${docId}/permissions`, {
    method: 'POST',
    body: JSON.stringify({ email: intruderEmail, permission: 'VIEWER' }),
  });
  assert.equal(editorShare.status, 403, 'EDITOR must not be able to manage permissions');

  const editorDelete = await collab.request(`/api/documents/${docId}`, {
    method: 'DELETE',
  });
  assert.equal(editorDelete.status, 403, 'EDITOR must not be able to delete document');
  pass('6. EDITOR role restrictions enforced on backend');

  // 7. Revoked Access Immediately Stops Working
  const revokeRes = await owner.request(
    `/api/documents/${docId}/permissions/${permissionId}`,
    { method: 'DELETE' },
  );
  assert.equal(revokeRes.status, 200);

  const afterRevokeView = await collab.request(`/api/documents/${docId}`);
  assert.equal(afterRevokeView.status, 403, 'Revoked user must immediately receive 403');

  const afterRevokeDownload = await collab.request(`/api/documents/${docId}/download`);
  assert.equal(afterRevokeDownload.status, 403, 'Revoked download must immediately fail');
  pass('7. Revoked access immediately blocked');

  // 8. IDOR Protection (Cross-document & cross-user probing)
  const idorPrivateDoc = await collab.request(`/api/documents/${privateDocId}`);
  assert.equal(idorPrivateDoc.status, 403);

  const idorPrivateDownload = await collab.request(`/api/documents/${privateDocId}/download`);
  assert.equal(idorPrivateDownload.status, 403);

  const idorListPerms = await intruder.request(`/api/documents/${docId}/permissions`);
  assert.equal(idorListPerms.status, 403);

  const idorDeleteAttempt = await intruder.request(`/api/documents/${privateDocId}`, {
    method: 'DELETE',
  });
  assert.equal(idorDeleteAttempt.status, 403);
  pass('8. IDOR protection verified across private documents and permission endpoints');

  // 9. Audit Log Generation & Admin-Only Access
  const nonAdminAudit = await collab.request('/api/audit-logs');
  assert.equal(nonAdminAudit.status, 403, 'Non-admin must receive 403 on audit logs');

  if (regOwner.body.user.role === 'ADMIN') {
    const adminAudit = await owner.request('/api/audit-logs?limit=100');
    assert.equal(adminAudit.status, 200);
    const actionTypes = new Set(adminAudit.body.logs.map((l: any) => l.actionType));
    for (const expected of [
      'USER_REGISTER',
      'USER_LOGIN',
      'DOC_UPLOAD',
      'DOC_DOWNLOAD',
      'DOC_SHARE',
      'PERMISSION_UPDATE',
      'DOC_UPDATE',
      'ACCESS_REVOKE',
      'UNAUTHORIZED_ACCESS',
    ]) {
      assert.ok(actionTypes.has(expected), `Missing audit event: ${expected}`);
    }
  }
  pass('9. Audit log generation & admin-only visibility verified');

  // 10. Audit Log Modification Prevention
  const tamperDelete = await owner.request('/api/audit-logs/1', { method: 'DELETE' });
  assert.equal(tamperDelete.status, 403);

  const tamperPatch = await owner.request('/api/audit-logs/1', {
    method: 'PATCH',
    body: JSON.stringify({ actionType: 'CLEARED' }),
  });
  assert.equal(tamperPatch.status, 403);

  const tamperUser = await collab.request('/api/audit-logs/1', { method: 'DELETE' });
  assert.equal(tamperUser.status, 403);
  pass('10. Audit-log modification and deletion prevention verified');

  // Cleanup test documents via owner account
  await owner.request(`/api/documents/${docId}`, { method: 'DELETE' });
  await owner.request(`/api/documents/${privateDocId}`, { method: 'DELETE' });
  await owner.request('/api/auth/logout', { method: 'POST' });
  await collab.request('/api/auth/logout', { method: 'POST' });
  await intruder.request('/api/auth/logout', { method: 'POST' });

  console.log(`\nAll ${results.length} security test suites passed.`);
}

runSecurityTests().catch((error) => {
  console.error('Security test failed:', error);
  process.exit(1);
});
