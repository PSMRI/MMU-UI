/*
 * AMRIT – Accessible Medical Records via Integrated Technology
 * Integrated EHR (Electronic Health Records) Solution
 *
 * Copyright (C) "Piramal Swasthya Management and Research Institute"
 *
 * This file is part of AMRIT.
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see https://www.gnu.org/licenses/.
 */

import {
  Component,
  HostBinding,
  OnInit,
  Input,
  ViewContainerRef,
} from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { environment } from 'src/environments/environment';
import { SyncIndicatorComponent } from '../../../data-sync/shared/ui/sync-indicator.component';
import packageJson from '../../../../../../package.json';
import { ZardDialogService } from 'Common-UI/v2/ui/dialog';
import { AuthService, ConfirmationService } from '../../services';
import { HttpServiceService } from '../../services/http-service.service';
import { IotService } from '../../services/iot.service';
import { IotBluetoothComponent } from '../iot-bluetooth/iot-bluetooth.component';
import { ShowCommitAndVersionDetailsComponent } from '../show-commit-and-version-details/show-commit-and-version-details.component';
import { SessionStorageService } from 'Common-UI/v2/registrar/services/session-storage.service';
import {
  isRadiographer,
  RADIOGRAPHER_ROLE,
} from '../../../radiographer/radiographer.access';
import { NgIf, NgFor, NgClass, TitleCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBluetooth,
  lucideBluetoothConnected,
  lucideCircleUser,
  lucideMapPin,
  lucideCircleHelp,
  lucidePower,
  lucideInfo,
  lucideFileText,
} from '@ng-icons/lucide';
import { tooltipImports } from 'Common-UI/v2/ui/tooltip';
import { menuImports } from 'Common-UI/v2/ui/menu';
import { ZardButtonComponent } from 'Common-UI/v2/ui/button';
import { ZardSelectImports } from 'Common-UI/v2/ui/select';

@Component({
  selector: 'app-header',
  templateUrl: './app-header.component.html',
  imports: [
    NgIf,
    NgFor,
    NgClass,
    FormsModule,
    RouterLink,
    RouterLinkActive,
    TitleCasePipe,
    NgIcon,
    ...tooltipImports,
    ...menuImports,
    ZardButtonComponent,
    ...ZardSelectImports,
    SyncIndicatorComponent,
  ],
  viewProviders: [
    provideIcons({
      lucideBluetooth,
      lucideBluetoothConnected,
      lucideCircleUser,
      lucideMapPin,
      lucideCircleHelp,
      lucidePower,
      lucideInfo,
      lucideFileText,
    }),
  ],
})
export class AppHeaderComponent implements OnInit {
  @HostBinding('class') hostClass = 'block';

  navigation = [
    {
      role: 'Registrar',
      link: '/registrar/search',
      label: 'Registrar',
      // work: [
      //   { link: '/registrar/registration', label: 'Registration' },
      //   { link: '/registrar/search', label: 'Search' },
      // ],
    },
    { role: 'Nurse', link: '/nurse-worklist', label: 'Nurse' },
    { role: 'Doctor', link: '/doctor-worklist', label: 'Doctor' },
    { role: 'Lab Technician', link: '/lab/worklist', label: 'Lab Technician' },
    {
      role: 'Pharmacist',
      link: '/pharmacist/pharmacist-worklist',
      label: 'Pharmacist',
    },
    {
      role: 'Radiologist',
      link: '/radiologist-worklist',
      label: 'Radiologist',
    },
    {
      role: 'Oncologist',
      link: '/oncologist-worklist',
      label: 'Oncologist',
    },
    { role: 'DataSync', link: '/datasync', label: 'Data Sync' },
    { role: 'Reports', link: '/reports', label: 'Reports' },
  ];
  language_file_path: any = './assets/';
  app_language: any = 'English';
  currentLanguageSet: any;
  languageArray: any;
  @Input()
  showRoles = false;

  servicePoint!: any;
  userName!: any;
  isAuthenticated!: boolean;
  roles: any;
  helpURL: string = environment.licenseURL;
  isMMUOfflineQRCode = environment.isMMUOfflineQRCode;
  filteredNavigation: any;
  isConnected = true;
  status!: any;
  constructor(
    private readonly dialog: ZardDialogService,
    private readonly viewContainerRef: ViewContainerRef,
    private router: Router,
    private auth: AuthService,
    private confirmationService: ConfirmationService,
    public service: IotService,
    readonly sessionstorage: SessionStorageService,
    private http_service: HttpServiceService
  ) {}

  showSyncIndicator = false;

  /** Data sync runs only where this app is a van / camp laptop that syncs to central. */
  private hasDataSyncRole(): boolean {
    if (!environment.isMMUOfflineSync) {
      return false;
    }
    try {
      const roles = JSON.parse(this.sessionstorage.getItem('role') ?? 'null');
      return Array.isArray(roles) && roles.includes('DataSync');
    } catch {
      return false;
    }
  }

  ngOnInit() {
    this.service.disconnectValue$.subscribe(response => {
      if (response === undefined) this.isConnected = false;
      else this.isConnected = response;
    });
    this.getUIVersionAndCommitDetails();
    this.servicePoint = this.sessionstorage.getItem('servicePointName');
    this.userName = this.sessionstorage.getItem('userName');
    this.isAuthenticated = sessionStorage.getItem('isAuthenticated') === 'true';
    this.showSyncIndicator = this.isAuthenticated && this.hasDataSyncRole();
    if (this.showRoles) {
      const role: any = this.sessionstorage.getItem('role');
      this.roles = JSON.parse(role);
      this.filteredNavigation = this.navigation.filter(item => {
        if (this.roles !== null && this.roles.length > 0)
          return this.roles.includes(item.role);
      });
    }
    if (this.isAuthenticated) {
      this.fetchLanguageSet();
    }
    this.status = this.sessionstorage.getItem('providerServiceID');
  }

  DataSync() {
    this.router.navigate(['/datasync']);
  }
  fetchLanguageSet() {
    this.http_service.fetchLanguageSet().subscribe((languageRes: any) => {
      if (
        languageRes &&
        languageRes.data !== undefined &&
        languageRes !== null
      ) {
        this.languageArray = languageRes.data;
        this.getLanguage();
      }
    });
  }
  changeLanguage(language: any) {
    this.http_service
      .getLanguage(this.language_file_path + language + '.json')
      .subscribe(
        response => {
          if (response !== undefined && response !== null) {
            this.languageSuccessHandler(response, language);
          } else {
            this.confirmationService.alert(
              this.currentLanguageSet?.alerts?.info?.langNotDefinesd ??
                'Selected language is not defined',
              'error'
            );
          }
        },
        error => {
          this.confirmationService.alert(
            (this.currentLanguageSet?.alerts?.info?.comingUpWithThisLang ??
              'Selected language is coming up with') +
              ' ' +
              language,
            'error'
          );
        }
      );
  }
  getLanguage() {
    if (sessionStorage.getItem('setLanguage') !== null) {
      this.changeLanguage(sessionStorage.getItem('setLanguage'));
    } else {
      this.changeLanguage(this.app_language);
    }
  }

  languageSuccessHandler(response: any, language: any) {
    if (response === undefined) {
      this.confirmationService.alert(
        this.currentLanguageSet?.alerts?.info?.langNotDefinesd ??
          'Selected language is not defined',
        'error'
      );
      return;
    }

    if (response[language] !== undefined) {
      this.currentLanguageSet = response[language];
      sessionStorage.setItem('setLanguage', language);
      if (this.currentLanguageSet) {
        this.languageArray.forEach((item: any) => {
          if (item.languageName === language) {
            this.app_language = language;
          }
        });
      } else {
        this.app_language = language;
      }

      this.http_service.getCurrentLanguage(response[language]);
      this.rolenavigation();
    } else {
      this.confirmationService.alert(
        (this.currentLanguageSet?.alerts?.info?.comingUpWithThisLang ??
          'Selected language is coming up with') +
          ' ' +
          language,
        'error'
      );
    }
  }
  logout() {
    this.auth.logout().subscribe(res => {
      this.router.navigate(['/login']).then(result => {
        if (result) {
          this.changeLanguage('English');
          // this.sessionstorage.clear();
          sessionStorage.clear();
        }
      });
    });
  }
  // Highlights the correct nav tab for the current screen. routerLinkActive alone
  // fails inside the patient workarea, because that route
  // (/nurse-doctor/attendant/<nurse|doctor>/patient/:id) is a sibling of the
  // worklist route, not a prefix of it, so no tab matched.
  isNavItemActive(item: any): boolean {
    const url = (this.router.url || '').split('?')[0];
    if (item?.link && url.startsWith(item.link)) return true;
    const attendant = url.match(/\/attendant\/([^/]+)\//)?.[1];
    if (attendant === 'nurse' && item?.role === 'Nurse') return true;
    if (attendant === 'doctor' && item?.role === 'Doctor') return true;
    return false;
  }

  rolenavigation() {
    this.navigation = [
      {
        role: 'Registrar',
        link: '/registrar/search',
        label: this.currentLanguageSet.role_selection.Registrar,

        // work: [
        //   {
        //     link: '/registrar/registration',
        //     label: this.currentLanguageSet.ro.registration,
        //   },
        //   {
        //     link: '/registrar/search',
        //     label: this.currentLanguageSet.common.search,
        //   },
        // ],
      },
      {
        role: 'Nurse',
        link: '/nurse-doctor/nurse-worklist',
        label: this.currentLanguageSet.role_selection.Nurse,
      },
      {
        role: 'Doctor',
        link: '/nurse-doctor/doctor-worklist',
        label: this.currentLanguageSet.role_selection.Doctor,
      },
      {
        role: 'Lab Technician',
        link: '/lab/worklist',
        label: this.currentLanguageSet.role_selection.LabTechnician,
      },
      {
        role: 'Pharmacist',
        link: '/pharmacist/pharmacist-worklist',
        label: this.currentLanguageSet.role_selection.Pharmacist,
      },
      {
        role: 'Radiologist',
        link: '/nurse-doctor/radiologist-worklist',
        label: this.currentLanguageSet.role_selection.Radiologist,
      },
      {
        role: 'Oncologist',
        link: '/nurse-doctor/oncologist-worklist',
        label: this.currentLanguageSet.role_selection.Oncologist,
      },
      {
        role: RADIOGRAPHER_ROLE,
        link: '/radiographer/worklist',
        label:
          this.currentLanguageSet.role_selection.Radiographer || 'Radiographer',
      },
      {
        role: 'DataSync',
        link: '/datasync',
        label: this.currentLanguageSet.common.dataSync,
      },
    ];
    if (this.showRoles) {
      const role: any = this.sessionstorage.getItem('role');
      this.roles = JSON.parse(role);
      if (this.roles !== undefined && this.roles !== null) {
        // The Radiographer entry follows the user's role, not a mapped screen.
        const radiographer = isRadiographer(this.sessionstorage);
        this.filteredNavigation = this.navigation.filter(item =>
          item.role === RADIOGRAPHER_ROLE
            ? radiographer
            : this.roles.includes(item.role)
        );
      }
    }
  }
  commitDetailsUI: any;
  // Displayed app version comes from package.json (single source of truth);
  // git-version.json is still used for the commit hash in the details dialog.
  versionUI = packageJson.version;
  getUIVersionAndCommitDetails() {
    const commitDetailsPath: any = 'assets/git-version.json';
    this.auth.getUIVersionAndCommitDetails(commitDetailsPath).subscribe(
      res => {
        this.commitDetailsUI = res;
      },
      err => {}
    );
  }
  showVersionAndCommitDetails() {
    this.auth.getAPIVersionAndCommitDetails().subscribe(
      (res: any) => {
        if (res.statusCode === 200) {
          this.constructAPIAndUIDetails(res.data);
        }
      },
      err => {}
    );
  }
  constructAPIAndUIDetails(apiVersionAndCommitDetails: any) {
    const data = {
      commitDetailsUI: {
        version: packageJson.version,
        commit: this.commitDetailsUI?.['commit'],
      },
      commitDetailsAPI: {
        version: apiVersionAndCommitDetails['git.build.version'] || 'NA',
        commit: apiVersionAndCommitDetails['git.commit.id'] || 'NA',
      },
    };
    if (data) {
      this.showData(data);
    }
  }
  showData(versionData: any) {
    this.dialog.create({
      zContent: ShowCommitAndVersionDetailsComponent,
      zData: versionData,
      zHideFooter: true,
      zClosable: false,
      zViewContainerRef: this.viewContainerRef,
    });
  }

  openIOT() {
    this.dialog.create({
      zContent: IotBluetoothComponent,
      zWidth: '600px',
      zHideFooter: true,
      zClosable: false,
      zViewContainerRef: this.viewContainerRef,
    });
  }
}
