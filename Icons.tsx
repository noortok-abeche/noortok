import { Feather } from '@expo/vector-icons';
import type { ComponentProps } from 'react';

type IconName = ComponentProps<typeof Feather>['name'];

export interface IconProps {
  name?: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
  fill?: string;
}

function renderIcon(name: IconName, { size = 24, color = '#000' }: IconProps) {
  return <Feather name={name} size={size} color={color} />;
}

export const Home = (p: IconProps) => renderIcon('home', p);
export const Search = (p: IconProps) => renderIcon('search', p);
export const Plus = (p: IconProps) => renderIcon('plus', p);
export const MessageCircle = (p: IconProps) => renderIcon('message-circle', p);
export const User = (p: IconProps) => renderIcon('user', p);
export const Play = (p: IconProps) => renderIcon('play', p);
export const Heart = (p: IconProps) => renderIcon('heart', p);
export const Share = (p: IconProps) => renderIcon('share', p);
export const Music = (p: IconProps) => renderIcon('music', p);
export const Settings = (p: IconProps) => renderIcon('settings', p);
export const LogOut = (p: IconProps) => renderIcon('log-out', p);
export const Wallet = (p: IconProps) => renderIcon('credit-card', p);
export const Users = (p: IconProps) => renderIcon('users', p);
export const Award = (p: IconProps) => renderIcon('award', p);
export const FileText = (p: IconProps) => renderIcon('file-text', p);
