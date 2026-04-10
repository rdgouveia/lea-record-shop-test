/*
  Warnings:

  - A unique constraint covering the columns `[name,artist]` on the table `disks` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "disks_name_artist_key" ON "disks"("name", "artist");
