export type SubtitlePreviewPosition = {
  x: number;
  y: number;
};

export type HiflySubtitleParams = {
  st_show: 1;
  st_font_name: string;
  st_font_size: number;
  st_primary_color: string;
  st_outline_color: string;
  st_width: number;
  st_height: number;
  st_pos_x: number;
  st_pos_y: number;
};

export const DEFAULT_SUBTITLE_PREVIEW_POSITION: SubtitlePreviewPosition = {
  x: 0.5,
  y: 0.82,
};
