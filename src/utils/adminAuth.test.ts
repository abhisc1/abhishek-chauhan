import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessSection,
  isAuthorizedAdminAccount,
  NON_ADMIN_ROLES,
  PRIMARY_ADMIN_EMAIL,
  resolveAllowedRole,
  resolveSafeSection,
} from './adminAuth';

test('isAuthorizedAdminAccount accepts primary verified admin email and rejects unverified or non-admin accounts', () => {
  assert.equal(
    isAuthorizedAdminAccount({
      uid: 'uid-admin',
      email: PRIMARY_ADMIN_EMAIL,
      emailVerified: true,
    }),
    true
  );

  assert.equal(
    isAuthorizedAdminAccount({
      uid: 'uid-admin-upper',
      email: 'ABHISHEK141992@GMAIL.COM',
      emailVerified: true,
    }),
    true
  );

  assert.equal(
    isAuthorizedAdminAccount({
      uid: 'uid-admin-unverified',
      email: PRIMARY_ADMIN_EMAIL,
      emailVerified: false,
    }),
    false
  );

  assert.equal(
    isAuthorizedAdminAccount({
      uid: 'uid-operator',
      email: 'operator@neelamtextile.com',
      emailVerified: true,
    }),
    false
  );

  assert.equal(isAuthorizedAdminAccount(null), false);
});

test('isAuthorizedAdminAccount accepts active cloud admin teamRole and rejects inactive or non-admin teamRole', () => {
  const otherUser = {
    uid: 'uid-co-admin',
    email: 'partner@neelamtextile.com',
    emailVerified: true,
  };

  assert.equal(
    isAuthorizedAdminAccount(otherUser, { role: 'admin', active: true }),
    true
  );
  assert.equal(
    isAuthorizedAdminAccount(otherUser, { role: 'admin', active: false }),
    false
  );
  assert.equal(
    isAuthorizedAdminAccount(otherUser, { role: 'approver', active: true }),
    false
  );
});

test('resolveAllowedRole blocks admin escalation without Admin login and allows non-admin roles without login', () => {
  assert.equal(resolveAllowedRole('admin', false), 'operator');
  assert.equal(resolveAllowedRole('admin', true), 'admin');

  for (const role of NON_ADMIN_ROLES) {
    assert.equal(resolveAllowedRole(role, false), role);
    assert.equal(resolveAllowedRole(role, true), role);
  }
});

test('canAccessSection and resolveSafeSection open standard sections without login and gate clientControl to Admin', () => {
  assert.equal(canAccessSection('dashboard', false), true);
  assert.equal(canAccessSection('entries', false), true);
  assert.equal(canAccessSection('machines', false), true);
  assert.equal(canAccessSection('billing', false), true);
  assert.equal(canAccessSection('team', false), true);

  assert.equal(canAccessSection('clientControl', false), false);
  assert.equal(resolveSafeSection('clientControl', false), 'dashboard');

  assert.equal(canAccessSection('clientControl', true), true);
  assert.equal(resolveSafeSection('clientControl', true), 'clientControl');
});
