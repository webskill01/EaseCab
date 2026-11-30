import { VehiclePapersScreen } from '@/features/papers/components/VehiclePapersScreen'

/** One saved vehicle's papers (Phase 32). Next 16: params is a Promise. */
export default async function VehiclePapersPage({ params }) {
  const { id } = await params
  return <VehiclePapersScreen id={id} />
}
