import { roomCodeSchema } from '@meet/shared';
import { redirect } from 'next/navigation';
import { RoomPage } from '@/components/room/RoomPage';

interface RoomPageProps {
  params: Promise<{ roomId: string }>;
}

export default async function RoomRoute({ params }: RoomPageProps) {
  const { roomId } = await params;

  const result = roomCodeSchema.safeParse(roomId);
  if (!result.success) {
    redirect('/');
  }

  return <RoomPage roomId={roomId} />;
}
