import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiResult } from '../../common/api-result';
import { Performer } from '../audit/audit.service';
import { By } from '../auth/auth-context';
import { Public } from '../auth/public.decorator';
import { PLATFORM_ADMIN, Roles } from '../auth/roles';
import { RateLimit } from '../auth/rate-limit';
import { SubmitContactDto, UpdateContactStatusDto } from './contact.dto';
import { ContactService } from './contact.service';

/** Anyone may send a message from the Contact page. Limited to five a minute per address. */
@Public()
@Controller('public/contact')
export class PublicContactController {
  constructor(private readonly contact: ContactService) {}

  @Post()
  @RateLimit(5)
  async submit(@Body() body: SubmitContactDto) {
    return new ApiResult(await this.contact.submit(body), 'Thank you, your message has been sent.');
  }
}

/** The platform admin reads and answers the contact inbox. */
@Roles(...PLATFORM_ADMIN)
@Controller('admin/contact-messages')
export class AdminContactController {
  constructor(private readonly contact: ContactService) {}

  @Get()
  async list(@Query('status') status?: string) {
    const filter = status === 'open' || status === 'closed' ? status : undefined;
    return new ApiResult(await this.contact.list(filter));
  }

  @Patch(':id')
  async setStatus(@Param('id', ParseUUIDPipe) id: string, @Body() body: UpdateContactStatusDto, @By() by: Performer) {
    return new ApiResult(await this.contact.setStatus(id, body, by), 'Message updated');
  }
}
