import { Navigate, Route, Routes } from 'react-router-dom';
import { GuestRoute, ProtectedRoute } from '@/routes/guards';
import { PublicLayout } from './layouts/AppLayout';
import { RootLayout } from './layouts/RootLayout';
import { WorkspaceLayout } from './components/workspace/WorkspaceLayout';
import { HomePage } from './pages/HomePage';
import { LoginPage, RegisterPage } from './pages/auth/AuthPages';
import {
  EcommerceVideoHubPage,
  ViralCopyPage,
  ViralCreatePage,
  ViralTranslatePage,
} from './pages/ecommerce/VideoPages';
import { ListingImagesPage, TryOnPage } from './pages/ecommerce/ImagePages';
import {
  TextChannelPage,
  VoiceDrivenPage,
} from './pages/digital-human/DigitalHumanPages';
import { SubtitleStylePage } from './pages/digital-human/SubtitleStylePage';
import { VoiceCloningPage } from './pages/digital-human/VoiceCloningPage';
import { AvatarPage } from './pages/digital-human/AvatarPage';
import {
  FreeModeEditImagePage,
  FreeModeEditVideosPage,
  FreeModeImageFusionPage,
  FreeModeImageVideoPage,
  FreeModeReferenceVideoPage,
  FreeModeTextImagePage,
  FreeModeTextVideoPage,
} from './pages/free-mode/FreeModePages';
import { ExplorePage, GalleryPage } from './pages/GeneralPages';
import { HistoricalQueuePage } from './pages/HistoricalQueuePage';
import { MyPage } from './pages/MyPage';
import { TaskDetailPage } from './pages/TaskDetailPage';
import { TopUpPage } from './pages/TopUpPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<RootLayout />}>
        <Route element={<PublicLayout />}>
          <Route index element={<HomePage />} />
          <Route element={<GuestRoute />}>
            <Route path="login" element={<LoginPage />} />
            <Route path="register" element={<RegisterPage />} />
          </Route>
        </Route>

        <Route element={<WorkspaceLayout />}>
          <Route path="explore" element={<ExplorePage />} />
          <Route element={<ProtectedRoute />}>
            <Route path="ecommerce/video" element={<EcommerceVideoHubPage />} />
          <Route path="ecommerce/video/viral-copy" element={<ViralCopyPage />} />
          <Route path="ecommerce/video/translate" element={<ViralTranslatePage />} />
          <Route path="ecommerce/video/create" element={<ViralCreatePage />} />
          <Route path="ecommerce/image/listing-images" element={<ListingImagesPage />} />
          <Route path="ecommerce/image/try-on" element={<TryOnPage />} />
          <Route path="digital-human" element={<Navigate to="/digital-human/text-channel" replace />} />
          <Route path="digital-human/text-channel" element={<TextChannelPage />} />
          <Route path="digital-human/subtitle-style" element={<SubtitleStylePage />} />
          <Route path="digital-human/voice-cloning" element={<VoiceCloningPage />} />
          <Route path="digital-human/avatar" element={<AvatarPage />} />
          <Route path="digital-human/voice-driven" element={<VoiceDrivenPage />} />
          <Route path="free-mode" element={<Navigate to="/free-mode/video/text-video" replace />} />
          <Route path="free-mode/video/text-video" element={<FreeModeTextVideoPage />} />
          <Route path="free-mode/video/image-video" element={<FreeModeImageVideoPage />} />
          <Route path="free-mode/video/reference-video" element={<FreeModeReferenceVideoPage />} />
          <Route path="free-mode/video/edit-videos" element={<FreeModeEditVideosPage />} />
          <Route path="free-mode/image/text-image" element={<FreeModeTextImagePage />} />
          <Route path="free-mode/image/edit-image" element={<FreeModeEditImagePage />} />
          <Route path="free-mode/image/image-fusion" element={<FreeModeImageFusionPage />} />
          <Route path="free-mode/image/blend" element={<Navigate to="/free-mode/image/image-fusion" replace />} />
          <Route path="gallery" element={<GalleryPage />} />
          <Route path="my" element={<MyPage />} />
          <Route path="top-up" element={<TopUpPage />} />
          <Route path="historical-queue" element={<HistoricalQueuePage />} />
          <Route path="tasks/:taskId" element={<TaskDetailPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
