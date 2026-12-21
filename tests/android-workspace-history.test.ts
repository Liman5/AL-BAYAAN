import assert from 'node:assert/strict';
import test from 'node:test';
import { isWorkspaceAllowedForRole } from '../lib/androidSession';

test('restored Android history only resumes paths belonging to the active role', () => {
  assert.equal(isWorkspaceAllowedForRole('/admin', 'teacher'), false);
  assert.equal(isWorkspaceAllowedForRole('/admin/users', 'teacher'), false);
  assert.equal(isWorkspaceAllowedForRole('/teacher/dashboard', 'school_admin'), false);
  assert.equal(isWorkspaceAllowedForRole('/teacher/grades', 'teacher'), true);
  assert.equal(isWorkspaceAllowedForRole('/teacher-old', 'teacher'), false);
  assert.equal(isWorkspaceAllowedForRole('/admin', 'super_admin'), true);
  assert.equal(isWorkspaceAllowedForRole('/admin', 'school_admin'), true);
  assert.equal(isWorkspaceAllowedForRole('/student/dashboard', 'student'), true);
  assert.equal(isWorkspaceAllowedForRole('/parent/dashboard', 'parent'), true);
  assert.equal(isWorkspaceAllowedForRole('/auth/direction', 'school_admin'), false);
  assert.equal(isWorkspaceAllowedForRole('/teacher/dashboard', null), false);
});
