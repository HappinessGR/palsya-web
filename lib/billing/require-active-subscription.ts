import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import { getBillingStatus } from './trial-subscription.service';

/**
 * Patient pages that need a running trial or a paid subscription. Anyone else
 * goes to /pricing with the reason, which the pricing page explains.
 */
export async function requireActiveSubscription() {
  const { userId } = await auth();
  if (!userId) redirect('/sign-in');

  const { status } = await getBillingStatus(userId);
  if (status === 'trialing' || status === 'active') return;
  if (status === 'past_due' || status === 'unpaid') redirect('/pricing?reason=payment_failed');
  if (status === 'none') redirect('/pricing?reason=no_plan');
  redirect('/pricing?reason=trial_ended');
}
