import type { ComponentType } from "react";
import {
  AirplayIcon as Airplay,
  ArrowLeftIcon as ArrowLeft,
  ArrowRightIcon as ArrowRight,
  ArrowSquareOutIcon as ArrowSquareOut,
  ArrowUpRightIcon as ArrowUpRight,
  CaretDownIcon as CaretDown,
  CaretLeftIcon as CaretLeft,
  CaretRightIcon as CaretRight,
  CaretUpDownIcon as CaretUpDown,
  ChatCircleIcon as ChatCircle,
  CheckIcon as Check,
  CheckCircleIcon as CheckCircle,
  ClipboardTextIcon as ClipboardText,
  CopyIcon as Copy,
  DotsThreeIcon as DotsThree,
  FileIcon as File,
  FolderIcon as Folder,
  FolderOpenIcon as FolderOpen,
  GitForkIcon as GitFork,
  HashIcon as Hash,
  HouseIcon as House,
  InfoIcon as Info,
  LightbulbIcon as Lightbulb,
  LinkIcon as Link,
  MagnifyingGlassIcon as MagnifyingGlass,
  MagnifyingGlassMinusIcon as MagnifyingGlassMinus,
  MagnifyingGlassPlusIcon as MagnifyingGlassPlus,
  MonitorIcon as Monitor,
  MoonIcon as Moon,
  PencilSimpleIcon as PencilSimple,
  SidebarSimpleIcon as SidebarSimple,
  StarIcon as Star,
  SunIcon as Sun,
  SunHorizonIcon as SunHorizon,
  TextAlignLeftIcon as TextAlignLeft,
  TranslateIcon as Translate,
  WarningIcon as Warning,
  WarningCircleIcon as WarningCircle,
  XIcon as X,
  XCircleIcon as XCircle,
  type IconProps,
} from "@phosphor-icons/react";

function wrap(Icon: ComponentType<IconProps>) {
  return function PhosphorFumadocsIcon(props: IconProps) {
    return <Icon weight="regular" {...props} />;
  };
}

export const FdAirplay = wrap(Airplay);
export const FdArrowLeft = wrap(ArrowLeft);
export const FdArrowRight = wrap(ArrowRight);
export const FdArrowUpRight = wrap(ArrowUpRight);
export const FdCheck = wrap(Check);
export const FdChevronDown = wrap(CaretDown);
export const FdChevronLeft = wrap(CaretLeft);
export const FdChevronRight = wrap(CaretRight);
export const FdChevronsUpDown = wrap(CaretUpDown);
export const FdCircleCheck = wrap(CheckCircle);
export const FdCircleExclamationPoint = wrap(WarningCircle);
export const FdCircleX = wrap(XCircle);
export const FdClipboard = wrap(ClipboardText);
export const FdCopyCheck = wrap(Check);
export const FdCopy = wrap(Copy);
export const FdEllipsis = wrap(DotsThree);
export const FdExternalLink = wrap(ArrowSquareOut);
export const FdFile = wrap(File);
export const FdFolderOpen = wrap(FolderOpen);
export const FdFolder = wrap(Folder);
export const FdGitFork = wrap(GitFork);
export const FdHash = wrap(Hash);
export const FdHouse = wrap(House);
export const FdInfo = wrap(Info);
export const FdLanguages = wrap(Translate);
export const FdLightbulb = wrap(Lightbulb);
export const FdLink = wrap(Link);
export const FdMessageCircle = wrap(ChatCircle);
export const FdMonitor = wrap(Monitor);
export const FdMoon = wrap(Moon);
export const FdPanelLeft = wrap(SidebarSimple);
export const FdSearch = wrap(MagnifyingGlass);
export const FdSquarePen = wrap(PencilSimple);
export const FdStar = wrap(Star);
export const FdSunMoon = wrap(SunHorizon);
export const FdSun = wrap(Sun);
export const FdTextAlignStart = wrap(TextAlignLeft);
export const FdTriangleExclamationPoint = wrap(Warning);
export const FdX = wrap(X);
export const FdZoomIn = wrap(MagnifyingGlassPlus);
export const FdZoomOut = wrap(MagnifyingGlassMinus);
