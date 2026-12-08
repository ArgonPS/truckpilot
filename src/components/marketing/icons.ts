import { BellIcon, BuildingIcon, CalendarIcon, ChartColumnIcon, ClipboardCheckIcon, FileTextIcon, FolderLockIcon, GraduationCapIcon, SearchIcon, ShieldCheckIcon, TruckIcon, UsersIcon } from "lucide-react";
import type { IconKey } from "@/content/landing-pages";

export const MARKETING_ICONS: Record<IconKey, typeof BellIcon> = {
  users: UsersIcon, truck: TruckIcon, file: FileTextIcon, calendar: CalendarIcon, shield: ShieldCheckIcon, graduation: GraduationCapIcon,
  clipboard: ClipboardCheckIcon, bell: BellIcon, search: SearchIcon, folder: FolderLockIcon, chart: ChartColumnIcon, building: BuildingIcon,
};
