# 3D ofis modelleri

Panelin [3D ofis sahnesi](../../src/web/office3d/scene.tsx) buradaki betiklerle üretilir. Bina, mobilya, karakter, hareket ve dokuların tamamı bu projeye özgüdür. Dışarıdan model veya doku alınmaz.

Paneli çalıştırmak için bu araçlar gerekmez. Üretilen dosyalar [assets](../../src/web/office3d/assets) klasöründedir. Betikler yalnızca modeller değişince çalıştırılır.

## Gereken program

Blender 4.5.10 LTS, taşınabilir Windows sürümü. Ücretsizdir, hesap ve yönetici yetkisi istemez. [blender.org](https://download.blender.org/release/Blender4.5/) adresinden indirilip `%LOCALAPPDATA%\Programs\Blender` altına açılır. Kaldırmak için klasör silinir.

```powershell
$blender = "$env:LOCALAPPDATA\Programs\Blender\blender-4.5.10-windows-x64\blender.exe"
```

## Bina ve ışık

```powershell
# Önizleme, dosyaları değiştirmez
& $blender --background --factory-startup --python tools/office3d/build.py -- onizleme gorunum=genel,mudur ornek=24 klasor=C:\Temp

# Bütün dosyaları son kalitede üretir. Depodaki dosyalar bu ayarla, yaklaşık 10 dakikada üretildi
& $blender --background --factory-startup --python tools/office3d/build.py -- boyut=4096 ornek=24
```

| Seçenek | Anlamı |
| --- | --- |
| `onizleme` | Görüntü üretir, panel dosyalarına dokunmaz |
| `gorunum=` | `genel`, `yazilim`, `mudur`, `yonetim`, `ortak`, `kahve`, `tasarim`, `toplanti`, `pazarlama` |
| `saat=` | Önizlemede `gunduz` veya `aksam`. Üretimde ikisi birlikte hesaplanır |
| `boyut=` | Işık haritasının kenarı, piksel. Deneme için 2048 yeterlidir |
| `ornek=` | Piksel başına ışık örneği. Yükseldikçe pürüz azalır, süre uzar |
| `cekirdek=` | Kullanılacak işlemci iş parçacığı |
| `doku` | Dokuları yeniden üretir |
| `sayim` | En çok üçgen kullanan modelleri listeler |

Işık haritası modellerin o çalıştırmadaki dizilimine bağlıdır. Bu yüzden gündüz, akşam ve bina dosyası her zaman aynı çalıştırmada üretilir. `ofis.json` ile `izgara-*.json` içindeki `layout` izi bunu gösterir, testler de eşleşmeyi denetler.

## Ofis çevresi

```powershell
& $blender --background --factory-startup --python-exit-code 1 --python tools/office3d/neighborhood.py --
```

[Mahalle betiği](neighborhood.py) binaları, ağaçları, aydınlatma elemanlarını ve otomobili üretir. `cevre.bin` iki temanın köşe renklerini ve ortak modeli içerir. `cevre-gunduz.webp` ve `cevre-aksam.webp` zemin dokusunu ve Cycles ile hesaplanan gölgeleri taşır. Zeminin merkezi, ofis tabanının merkezidir. Birim metredir.

Yalnızca otomobil veya yüzey rengi değişiyorsa komuta `model` eklenebilir. Yalnızca zemin için `zemin` kullanılır. Yapılar, ağaçlar veya lambalar taşındığında tam üretim gerekir. Lamba ve yol konumlarını [paneldeki çevreyle](../../src/web/office3d/neighborhood.ts) eşleştir. Koyu temayı ölçmek için derlemeden sonra `node test/ui/fps.js koyu 60` çalıştırılır.

## Karakterler

```powershell
& $blender --background --factory-startup --python tools/office3d/people.py -- onizleme kim=qa-engineer klasor=C:\Temp
& $blender --background --factory-startup --python tools/office3d/people.py
```

`kim=` verilen rolleri, `poz=klip:saniye` önizlemedeki hareketi seçer. Seçeneksiz çalıştırma 20 rolü ve sonradan eklenen ajanlar için dört yedek görünüşü `kisiler.glb` dosyasına yazar. Kahve molasındaki kupa da bu dosyadadır.

Paneldeki portreler aynı karakterlerden üretilir. Bir rolün görünüşü değişirse ikisi de yenilenir:

```powershell
& $blender --background --factory-startup --python tools/office3d/people.py -- portre
```

Portreler `src/web/portre` klasörüne yazılır. `kim=` yalnızca seçilen rolü, `kenar=` piksel boyutunu, `klasor=` başka bir hedefi belirler.

## Dosyalar

| Dosya | İçerik |
| --- | --- |
| [layout.json](../../src/web/office3d/layout.json) | Odalar, masalar, kapılar ve yürüme çizgileri. Betikler ve panel aynı dosyayı okur |
| [kit.py](kit.py) | Temel biçimler |
| [furniture.py](furniture.py) | Mobilya ve masa eşyaları |
| [scene.py](scene.py) | Duvarlar, zeminler ve yerleşim |
| [textures.py](textures.py) | Ahşap, halı, kumaş ve terrazzo dokuları |
| [build_steps.py](build_steps.py), [export.py](export.py) | Işık haritası ve panel dosyaları |
| [body.py](body.py), [people.py](people.py) | Gövde, giysi, saç ve rol görünüşleri |
| [motion.py](motion.py) | İskelet, 17 ortak hareket ve bisiklet için pedal çevirme |
| [street.ts](../../src/web/office3d/street.ts) | Ofisle aynı iskeleti kullanan yayalar ve bisikletli, bisiklet geometrisi ve sokak mobilyaları |

Masanın yeri veya yürüme çizgisi değişirse `npm.cmd test` yolların masalardan geçmediğini denetler.
