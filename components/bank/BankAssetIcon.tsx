import React from 'react';
import { SavingsKitten } from './SavingsKitten';
import { isImageValue } from '../../utils/blobRef';
import TokenImg from '../os/TokenImg';

/**
 * 银行资产图标的值是「一张图」还是「一段直接显示的文字（emoji）」。
 * 判断本身收口在 utils/blobRef 的 isImageValue（认 blobref 令牌 / data: / http(s) / 站内路径），
 * 这里只保留名字，方便 BankDollhouse 等调用方照旧引用。
 */
export const isBankAssetUrl = (value?: string | null): value is string => isImageValue(value);

export const DEFAULT_MANAGER = 'cafe-manager';
// Earlier defaults may still be saved in old shops. Keep custom portraits intact.
const originalManager = 'https://cdn.jsdelivr.net/gh/qegj567-cloud/SullyOS-assets@main/bgm/SULLY/XT.png';

export const isDefaultManager = (avatar: string) =>
    avatar === DEFAULT_MANAGER || avatar === 'pig-manager' || avatar === originalManager;

interface BankAssetIconProps {
    value?: string | null;
    alt?: string;
    imgClassName: string;
    textClassName: string;
}

const BankAssetIcon: React.FC<BankAssetIconProps> = ({
    value,
    alt = '',
    imgClassName,
    textClassName,
}) => {
    if (!value) return null;
    if (isDefaultManager(value)) return <SavingsKitten pose="cafe" className={imgClassName}/>;
    const emoji = value.match(/^https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/twemoji\/[\d.]+\/72x72\/([0-9a-f]{4,5})\.png$/i);
    if (emoji) return <span className={textClassName}>{String.fromCodePoint(parseInt(emoji[1], 16))}</span>;

    if (isBankAssetUrl(value)) {
        return <TokenImg value={value} alt={alt} className={imgClassName} draggable={false} />;
    }

    return <span className={textClassName}>{value}</span>;
};

export default BankAssetIcon;
