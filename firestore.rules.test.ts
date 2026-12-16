/**
 * Phase 0 Security Rules Verification Matrix for antiadiaz.com CMS.
 * Validates the Dirty Dozen adversarial cases defined in security_spec.md.
 */

export interface RulesTestCase {
  id: string;
  description: string;
  actor: 'anonymous' | 'non_owner' | 'unverified_owner' | 'owner';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_SECURITY_CASES: RulesTestCase[] = [
  {
    id: 'DD-01',
    description: 'Anonymous user cannot mutate site_content/home_dev_design',
    actor: 'anonymous',
    operation: 'update',
    path: 'site_content/home_dev_design',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    description: 'Verified non-owner Google account cannot mutate site_content',
    actor: 'non_owner',
    operation: 'create',
    path: 'site_content/home_dev_design',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    description: 'Unverified owner email spoof is rejected on write',
    actor: 'unverified_owner',
    operation: 'update',
    path: 'projects/rubearth',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    description: 'Ghost field (isVerified: true) fails strict hasOnly blueprint',
    actor: 'owner',
    operation: 'create',
    path: 'projects/rubearth',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    description: 'Owner cannot spoof ownerUid to another user on update',
    actor: 'owner',
    operation: 'update',
    path: 'projects/rubearth',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    description: 'Invalid path ID with dots or >128 chars is rejected',
    actor: 'owner',
    operation: 'create',
    path: 'projects/invalid..slug',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    description: 'Oversized description string (>3000 chars) is rejected',
    actor: 'owner',
    operation: 'update',
    path: 'projects/rubearth',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    description: 'Invalid aspect enum or out-of-range col is rejected',
    actor: 'owner',
    operation: 'create',
    path: 'projects/custom-card',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    description: 'Mutating immutable createdAt timestamp on update is rejected',
    actor: 'owner',
    operation: 'update',
    path: 'projects/rubearth',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    description: 'Forging client updatedAt instead of request.time is rejected',
    actor: 'owner',
    operation: 'update',
    path: 'site_content/home_dev_design',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    description: 'Public visitor cannot list media_assets or site_content collections',
    actor: 'anonymous',
    operation: 'list',
    path: 'media_assets',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    description: 'Public visitor cannot get or list unpublished projects',
    actor: 'anonymous',
    operation: 'get',
    path: 'projects/draft-hidden-item',
    expected: 'PERMISSION_DENIED',
  },
];
