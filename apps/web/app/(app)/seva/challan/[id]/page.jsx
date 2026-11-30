import { ChallanVehicleScreen } from '@/features/challan/components/ChallanVehicleScreen'
/** One vehicle's challans (Phase 33). Next 16: params is a Promise. */
export default async function ChallanVehiclePage({ params }) {
  const { id } = await params
  return <ChallanVehicleScreen id={id} />
}
